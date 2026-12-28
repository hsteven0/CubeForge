import { Channel, invoke } from '@tauri-apps/api/core';
import { type CubeLink, LinkProblem, type LinkProblemKind, type NearbyDevice } from '../smart/link.ts';

type LinkEvent = { type: 'packet'; data: number[] } | { type: 'disconnected' };

async function call(command: string, details?: Record<string, unknown>): Promise<void> {
  try {
    await invoke(command, details);
  } catch (error) {
    const { kind = 'other', message = String(error) } = (typeof error === 'object' && error ? error : {}) as { kind?: LinkProblemKind; message?: string };
    throw new LinkProblem(kind, message);
  }
}

/** Goes up with every connect and disconnect, also after the page was loaded again. Only the newest one counts. */
let newest = Date.now();
/** Looking and stopping to look are done in the order they were asked for. */
let looking: Promise<unknown> = Promise.resolve();
const inOrder = (work: () => Promise<void>): Promise<void> => {
  const done = looking.then(work, work);
  looking = done.catch(() => {});
  return done;
};

/** The other half is in src-tauri/src/bluetooth.rs. */
export const desktopLink: CubeLink = {
  scan(onDevice) {
    const channel = new Channel<NearbyDevice>();
    channel.onmessage = onDevice;
    return inOrder(() => call('cube_scan', { onDevice: channel }));
  },
  stopScan: () => inOrder(() => call('cube_stop_scan')),
  connect(address, { service, command, state }, onPacket, onDropped) {
    const channel = new Channel<LinkEvent>();
    channel.onmessage = (event) => (event.type === 'packet' ? onPacket(Uint8Array.from(event.data)) : onDropped());
    return call('cube_connect', { number: ++newest, address, service, command, state, onEvent: channel });
  },
  send: (packet) => call('cube_send', { data: Array.from(packet) }),
  disconnect: () => call('cube_disconnect', { number: ++newest }),
  openSettings: () => call('open_bluetooth_settings'),
};
