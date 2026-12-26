/** A new element with a class and, if given, text. Text is never read as HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Runs `run`, and passes on only the answer to the newest call: an older one that arrives late is dropped. */
export function latest<A, T>(run: (arg: A) => Promise<T>, show: (value: T) => void, fail: (error: unknown) => void) {
  let newest = 0;
  const call = (arg: A) => {
    const mine = ++newest;
    run(arg).then(
      (value) => mine === newest && show(value),
      (error) => mine === newest && fail(error),
    );
  };
  /** Drop whatever is still on its way. */
  call.cancel = () => {
    newest++;
  };
  return call;
}
