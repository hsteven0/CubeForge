import { useApp } from '../state/appStore.ts';
import { type KeyId, keyName } from './keys.ts';

/** The key for something, as it is set now. */
export const Key = ({ id }: { id: KeyId }) => <span className="key">{useKeyName(id)}</span>;
export const useKeyName = (id: KeyId): string => keyName(useApp((s) => s.settings.keys[id]));
