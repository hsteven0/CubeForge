//! Holds at most one connection. Whatever is cancelled, at any moment, ends up closed.

use std::future::Future;

use tokio::sync::{watch, Mutex};

pub trait Close {
    fn close(self) -> impl Future<Output = ()> + Send;
}

pub struct Slot<L> {
    current: Mutex<Option<L>>,
    /// The number of the newest request to connect or disconnect. Everything older is cancelled.
    newest: watch::Sender<u64>,
    /// Only one attempt at a time, so a new one starts after the old one has cleaned up.
    turn: Mutex<()>,
}

impl<L> Default for Slot<L> {
    fn default() -> Self {
        Self { current: Mutex::new(None), newest: watch::Sender::new(0), turn: Mutex::new(()) }
    }
}

impl<L: Close> Slot<L> {
    /// Requests can arrive in another order than they were made, so their numbers count, not when they get here.
    fn announce(&self, number: u64) {
        self.newest.send_if_modified(|newest| {
            let is_newer = number > *newest;
            *newest = number.max(*newest);
            is_newer
        });
    }

    async fn close_current(&self) {
        let link = self.current.lock().await.take();
        if let Some(link) = link {
            link.close().await;
        }
    }

    /// Makes a connection with `make`. When that fails or is cancelled halfway, `undo` cleans up. None means cancelled.
    pub async fn open<E>(
        &self,
        number: u64,
        make: impl Future<Output = Result<L, E>>,
        undo: impl Future<Output = ()>,
    ) -> Option<Result<(), E>> {
        self.announce(number);
        let mut newest = self.newest.subscribe();
        let _turn = self.turn.lock().await;
        if *newest.borrow() != number {
            return None;
        }
        self.close_current().await;
        let made = tokio::select! {
            biased;
            _ = newest.wait_for(|n| *n != number) => None,
            made = make => Some(made),
        };
        match made {
            Some(Ok(link)) => {
                let mut current = self.current.lock().await;
                // Checked while holding the lock. A later disconnect waits for it, and then finds the link.
                if *self.newest.borrow() == number {
                    *current = Some(link);
                    return Some(Ok(()));
                }
                drop(current);
                link.close().await;
                None
            }
            Some(Err(error)) => {
                undo.await;
                Some(Err(error))
            }
            None => {
                undo.await;
                None
            }
        }
    }

    /// Cancels an attempt that is going on, closes the connection, and returns when both are really over.
    pub async fn close(&self, number: u64) {
        self.announce(number);
        let _turn = self.turn.lock().await;
        // Something newer may have connected in the meantime. That one stays.
        if *self.newest.borrow() == number {
            self.close_current().await;
        }
    }

    pub async fn with<T>(&self, work: impl AsyncFnOnce(Option<&L>) -> T) -> T {
        work(self.current.lock().await.as_ref()).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::SeqCst};
    use std::sync::Arc;
    use std::time::Duration;
    use tokio::time::sleep;

    /// A pretend cube. It counts how many connections it has.
    #[derive(Default)]
    struct Cube {
        connected: AtomicBool,
        times: AtomicUsize,
    }
    struct Link(Arc<Cube>);
    impl Close for Link {
        async fn close(self) {
            sleep(Duration::from_millis(3)).await;
            self.0.connected.store(false, SeqCst);
        }
    }

    /// Connecting in steps, like the real one: find, connect, look at its services, subscribe.
    async fn make(cube: Arc<Cube>, fails: bool) -> Result<Link, &'static str> {
        sleep(Duration::from_millis(5)).await;
        cube.connected.store(true, SeqCst);
        cube.times.fetch_add(1, SeqCst);
        for _ in 0..3 {
            sleep(Duration::from_millis(5)).await;
        }
        if fails { Err("no") } else { Ok(Link(cube)) }
    }
    async fn undo(cube: Arc<Cube>) {
        sleep(Duration::from_millis(3)).await;
        cube.connected.store(false, SeqCst);
    }
    async fn is_linked(slot: &Slot<Link>) -> bool {
        slot.with(async |link| link.is_some()).await
    }

    #[tokio::test(start_paused = true)]
    async fn cancelled_at_every_moment_it_ends_up_disconnected() {
        for moment in 0..40 {
            let cube = Arc::new(Cube::default());
            let slot = Slot::default();
            let connect = slot.open(1, make(cube.clone(), false), undo(cube.clone()));
            let cancel = async {
                sleep(Duration::from_millis(moment)).await;
                slot.close(2).await;
                assert!(!cube.connected.load(SeqCst), "disconnecting is over only when it is, at {moment}");
            };
            tokio::join!(connect, cancel);
            assert!(!cube.connected.load(SeqCst) && !is_linked(&slot).await, "cancelled after {moment} ms");
            // And it can be connected again.
            assert_eq!(slot.open(3, make(cube.clone(), false), undo(cube.clone())).await, Some(Ok(())));
            assert!(cube.connected.load(SeqCst) && is_linked(&slot).await);
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a_disconnect_that_overtakes_its_connect_still_wins() {
        let cube = Arc::new(Cube::default());
        let slot = Slot::default();
        slot.close(2).await;
        assert_eq!(slot.open(1, make(cube.clone(), false), undo(cube.clone())).await, None);
        assert_eq!(cube.times.load(SeqCst), 0);
    }

    #[tokio::test(start_paused = true)]
    async fn the_newest_connect_wins_at_every_moment() {
        for moment in 0..40 {
            let (first, second) = (Arc::new(Cube::default()), Arc::new(Cube::default()));
            let slot = Slot::default();
            let one = slot.open(1, make(first.clone(), false), undo(first.clone()));
            let two = async {
                sleep(Duration::from_millis(moment)).await;
                slot.open(2, make(second.clone(), false), undo(second.clone())).await
            };
            let (_, result) = tokio::join!(one, two);
            assert_eq!(result, Some(Ok(())));
            assert!(!first.connected.load(SeqCst) && second.connected.load(SeqCst), "after {moment} ms");
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a_failed_attempt_cleans_up() {
        let cube = Arc::new(Cube::default());
        let slot = Slot::default();
        assert_eq!(slot.open(1, make(cube.clone(), true), undo(cube.clone())).await, Some(Err("no")));
        assert!(!cube.connected.load(SeqCst));
    }
}
