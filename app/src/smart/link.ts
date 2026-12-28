// The Bluetooth side, as the rest of the app sees it. It only passes bytes and knows nothing about cubes.

export interface NearbyDevice { address: string; name: string | null }
export interface LinkIds { service: string; command: string; state: string }
export type LinkProblemKind = 'off' | 'missing' | 'unsupported' | 'other';

export class LinkProblem extends Error {
  readonly kind: LinkProblemKind;
  constructor(kind: LinkProblemKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

export interface CubeLink {
  /** Calls back for every device it hears, again and again. */
  scan(onDevice: (device: NearbyDevice) => void): Promise<void>;
  stopScan(): Promise<void>;
  connect(address: string, ids: LinkIds, onPacket: (packet: Uint8Array) => void, onDropped: () => void): Promise<void>;
  send(packet: Uint8Array): Promise<void>;
  disconnect(): Promise<void>;
  openSettings(): Promise<void>;
}
