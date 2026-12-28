//! A plain Bluetooth pipe. It looks for devices, connects, and passes raw bytes both ways.
//! It knows nothing about cubes: TypeScript supplies the UUIDs and does all decoding.

use std::time::Duration;

use btleplug::api::{
    Central, CentralEvent, CentralState, Characteristic, Manager as _, Peripheral as _, ScanFilter, WriteType,
};
use btleplug::platform::{Adapter, Manager, Peripheral, PeripheralId};
use futures::StreamExt;
use serde::Serialize;
use tauri::async_runtime::{spawn, JoinHandle};
use tauri::{ipc::Channel, State};
use tokio::sync::{Mutex, OnceCell};
use tokio::time::timeout;
use uuid::Uuid;

use crate::slot::{Close, Slot};

const LONGEST_CLOSE: Duration = Duration::from_secs(2);

#[derive(Default)]
pub struct Bluetooth {
    adapter: OnceCell<Adapter>,
    scan: Mutex<Option<JoinHandle<()>>>,
    link: Slot<Link>,
}

impl Close for Link {
    async fn close(self) {
        self.reader.abort();
        // The cube may already be gone, so failures here do not matter.
        let _ = timeout(LONGEST_CLOSE, self.peripheral.unsubscribe(&self.state)).await;
        hang_up(&self.peripheral).await;
    }
}

async fn hang_up(peripheral: &Peripheral) {
    let _ = timeout(LONGEST_CLOSE, peripheral.disconnect()).await;
}

struct Link {
    peripheral: Peripheral,
    command: Characteristic,
    state: Characteristic,
    reader: JoinHandle<()>,
}

#[derive(Clone, Serialize)]
pub struct Device {
    address: String,
    name: Option<String>,
    rssi: Option<i16>,
}

#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum LinkEvent {
    Packet { data: Vec<u8> },
    Disconnected,
}

/// What went wrong. TypeScript shows something else for each kind.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    /// Bluetooth is turned off in Windows.
    Off,
    /// This PC has no Bluetooth.
    Missing,
    /// It isn't a cube CubeForge can read.
    Unsupported,
    Other,
}

#[derive(Serialize)]
pub struct Problem {
    kind: Kind,
    message: String,
}

type Reply<T> = Result<T, Problem>;

fn problem(kind: Kind, message: &str) -> Problem {
    Problem { kind, message: message.into() }
}

fn other(error: impl std::fmt::Display) -> Problem {
    problem(Kind::Other, &error.to_string())
}

impl Bluetooth {
    async fn adapter(&self) -> Reply<&Adapter> {
        self.adapter
            .get_or_try_init(|| async {
                let manager = Manager::new().await.map_err(other)?;
                let adapters = manager.adapters().await.map_err(other)?;
                adapters
                    .into_iter()
                    .next()
                    .ok_or_else(|| problem(Kind::Missing, "This PC has no Bluetooth."))
            })
            .await
    }

    async fn stop_scan(&self, scan: &mut Option<JoinHandle<()>>) -> Reply<()> {
        if let Some(task) = scan.take() {
            task.abort();
            self.adapter().await?.stop_scan().await.map_err(other)?;
        }
        Ok(())
    }
}

async fn describe(adapter: &Adapter, id: &PeripheralId) -> Option<Device> {
    let peripheral = adapter.peripheral(id).await.ok()?;
    let properties = peripheral.properties().await.ok()??;
    Some(Device {
        address: peripheral.address().to_string(),
        name: properties.local_name,
        rssi: properties.rssi,
    })
}

#[tauri::command]
pub async fn cube_scan(bluetooth: State<'_, Bluetooth>, on_device: Channel<Device>) -> Reply<()> {
    // Held until it runs, so stopping can't slip in between and miss it.
    let mut scan = bluetooth.scan.lock().await;
    bluetooth.stop_scan(&mut scan).await?;
    let adapter = bluetooth.adapter().await?.clone();
    if adapter.adapter_state().await.map_err(other)? == CentralState::PoweredOff {
        return Err(problem(Kind::Off, "Bluetooth is turned off in Windows."));
    }
    let mut events = adapter.events().await.map_err(other)?;
    adapter.start_scan(ScanFilter::default()).await.map_err(other)?;

    let task = spawn(async move {
        while let Some(event) = events.next().await {
            if let CentralEvent::DeviceDiscovered(id) | CentralEvent::DeviceUpdated(id) = event {
                if let Some(device) = describe(&adapter, &id).await {
                    if on_device.send(device).is_err() {
                        break;
                    }
                }
            }
        }
    });
    *scan = Some(task);
    Ok(())
}

#[tauri::command]
pub async fn cube_stop_scan(bluetooth: State<'_, Bluetooth>) -> Reply<()> {
    bluetooth.stop_scan(&mut *bluetooth.scan.lock().await).await
}

/// `number` goes up with every request to connect or disconnect, and only the newest one counts.
#[tauri::command]
pub async fn cube_connect(
    bluetooth: State<'_, Bluetooth>,
    number: u64,
    address: String,
    service: Uuid,
    command: Uuid,
    state: Uuid,
    on_event: Channel<LinkEvent>,
) -> Reply<()> {
    // Remembered as soon as it is known, because from then on there may be something to hang up.
    let found = std::sync::OnceLock::new();
    let make = async {
        let adapter = bluetooth.adapter().await?;
        let peripheral = adapter
            .peripherals()
            .await
            .map_err(other)?
            .into_iter()
            .find(|p| p.address().to_string() == address)
            .ok_or_else(|| problem(Kind::Other, "It is out of reach."))?;
        let peripheral = found.get_or_init(|| peripheral);
        open(adapter, peripheral, service, command, state, on_event).await
    };
    let undo = async {
        if let Some(peripheral) = found.get() {
            hang_up(peripheral).await;
        }
    };
    bluetooth.link.open(number, make, undo).await.unwrap_or_else(|| Err(problem(Kind::Other, "It was cancelled.")))
}

async fn open(
    adapter: &Adapter,
    peripheral: &Peripheral,
    service: Uuid,
    command: Uuid,
    state: Uuid,
    on_event: Channel<LinkEvent>,
) -> Reply<Link> {
    let limit = Duration::from_secs(15);
    peripheral.connect_with_timeout(limit).await.map_err(other)?;
    peripheral.discover_services_with_timeout(limit).await.map_err(other)?;

    let find = |uuid: Uuid| {
        peripheral
            .characteristics()
            .into_iter()
            .find(|c| c.service_uuid == service && c.uuid == uuid)
            .ok_or_else(|| problem(Kind::Unsupported, "This is not a GAN i4."))
    };
    let command = find(command)?;
    let state = find(state)?;

    // Listen before subscribing, so the first packet cannot be missed.
    let mut events = adapter.events().await.map_err(other)?;
    let mut packets = peripheral.notifications().await.map_err(other)?;
    peripheral.subscribe(&state).await.map_err(other)?;

    let id = peripheral.id();
    let uuid = state.uuid;
    let reader = spawn(async move {
        loop {
            tokio::select! {
                packet = packets.next() => match packet {
                    Some(packet) if packet.uuid == uuid => {
                        let _ = on_event.send(LinkEvent::Packet { data: packet.value });
                    }
                    Some(_) => {}
                    None => break,
                },
                event = events.next() => match event {
                    Some(CentralEvent::DeviceDisconnected(gone)) if gone == id => break,
                    Some(_) => {}
                    None => break,
                },
            }
        }
        let _ = on_event.send(LinkEvent::Disconnected);
    });

    Ok(Link { peripheral: peripheral.clone(), command, state, reader })
}

#[tauri::command]
pub async fn cube_send(bluetooth: State<'_, Bluetooth>, data: Vec<u8>) -> Reply<()> {
    // The link stays locked meanwhile, which keeps writes in order.
    bluetooth
        .link
        .with(async |link| {
            let link = link.ok_or_else(|| problem(Kind::Other, "No cube is connected."))?;
            timeout(Duration::from_secs(5), link.peripheral.write(&link.command, &data, WriteType::WithResponse))
                .await
                .map_err(|_| problem(Kind::Other, "The cube did not answer in time."))?
                .map_err(other)
        })
        .await
}

#[tauri::command]
pub async fn cube_disconnect(bluetooth: State<'_, Bluetooth>, number: u64) -> Reply<()> {
    bluetooth.link.close(number).await;
    Ok(())
}

/// Only shows the page in Windows. Turning Bluetooth on stays up to the person.
#[tauri::command]
pub fn open_bluetooth_settings() -> Reply<()> {
    std::process::Command::new("explorer").arg("ms-settings:bluetooth").spawn().map(|_| ()).map_err(other)
}
