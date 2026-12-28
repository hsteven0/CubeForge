import type { ReactNode } from 'react';

/** Something that needs a decision but not right now, at the bottom of the page. */
export function Notice({ title, children, buttons }: { title: string; children?: ReactNode; buttons: ReactNode }) {
  return (
    <div className="notice" role="status">
      <div><b>{title}</b>{children}</div>
      <div className="buttons">{buttons}</div>
    </div>
  );
}
