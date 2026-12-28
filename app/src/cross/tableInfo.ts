// What the window has to know about the tables. The solver itself only loads once Cross is opened.

export const TABLE_NAMES = ['cross', 'xcross'] as const;
export type TableName = (typeof TABLE_NAMES)[number];
export type Tables = Record<TableName, Uint8Array<ArrayBuffer>>;

export const TABLE_BYTES: Record<TableName, number> = { cross: 47_520, xcross: 18_247_680 };

/** SHA-256 of each table. A file with anything else in it is damaged. */
export const FINGERPRINTS: Record<TableName, string> = {
  cross: '8a0b7bc7617dcba535857cdb5f8badea59d60d1a42bed22bf27518cb098b717c',
  xcross: '73e25670ac14836a700550677a440c1e913259b679e70133c2e646fe9c160fa5',
};
