/**
 * The conversation's child flag (§19, P-9; M4 final m-4): ONE per panel conversation, read by the local safety check
 * (outage.ts), the scripted engine and the intake. Once a child turn is seen, every later turn of the conversation is
 * answered with `child.grownup`, and nothing is offered or written (no card of any kind): only an emergency still gets
 * the emergency line, with no ask. In memory only; a new conversation (clearConversation) forgets it.
 */
export interface ChildFlag {
  readonly on: boolean;
  set(): void;
  reset(): void;
}

let seen = false;
/** Whether a child has spoken on this page since it loaded, in any conversation: then there is no bug form and no error report. */
export const childSeen = (): boolean => seen;

export function createChildFlag(): ChildFlag {
  let on = false;
  return {
    get on() { return on; },
    set() { on = seen = true; },
    reset() { on = false; },
  };
}
