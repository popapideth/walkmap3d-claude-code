/** Just enough of the page for the tests of the house window and its form. Used by the tests only. */
/** What was brought into view and given the cursor, newest last. */
export const seen: { scrolled: StubNode[]; focused: StubNode[] } = { scrolled: [], focused: [] };

export class StubNode {
  placeholder = '';
  scrollIntoView() {
    seen.scrolled.push(this);
  }
  focus() {
    seen.focused.push(this);
  }
  children: StubNode[] = [];
  parent: StubNode | null = null;
  attributes = new Map<string, string>();
  private listeners = new Map<string, ((e: unknown) => void)[]>();
  private text = '';
  className = '';
  value = '';
  type = '';
  name = '';
  checked = false;
  disabled = false;
  hidden = false;
  scrollTop = 0;
  innerHTML = '';
  style = { setProperty: () => {} };
  open = false;
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
    this.fire('close');
  }
  querySelectorAll() {
    return [];
  }

  constructor(readonly tag: string) {}

  get textContent(): string {
    return this.text + this.children.map((c) => c.textContent).join('');
  }
  set textContent(value: string) {
    this.replaceChildren();
    this.text = value;
  }
  classList = {
    contains: (name: string) => this.className.split(' ').includes(name),
    toggle: (name: string, on = !this.classList.contains(name)) => {
      const rest = this.className.split(' ').filter((c) => c && c !== name);
      this.className = (on ? [...rest, name] : rest).join(' ');
    },
    add: (name: string) => this.classList.toggle(name, true),
    remove: (name: string) => this.classList.toggle(name, false),
  };
  append(...nodes: (StubNode | string)[]) {
    for (const node of nodes) {
      if (typeof node === 'string') this.text += node;
      else {
        node.remove();
        node.parent = this;
        this.children.push(node);
      }
    }
  }
  replaceChildren(...nodes: StubNode[]) {
    for (const child of this.children) child.parent = null;
    this.children = [];
    this.text = '';
    this.append(...nodes);
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  fire(type: string) {
    for (const fn of this.listeners.get(type) ?? []) fn({ target: this, preventDefault() {}, stopPropagation() {} });
  }

  /** Every node under this one that is not hidden. */
  shown(): StubNode[] {
    return this.children.filter((c) => !c.hidden).flatMap((c) => [c, ...c.shown()]);
  }
  button(text: string) {
    return this.shown().find((n) => n.tag === 'button' && n.textContent.includes(text));
  }
  /** The fields with this name, in page order. */
  fields(name: string) {
    return this.shown().filter((n) => n.name === name);
  }
  press(text: string) {
    const button = this.button(text);
    if (!button) throw new Error(`no button ${text}`);
    if (!button.disabled) button.fire('click');
  }
  enter(name: string, value: string, which = 0) {
    const field = this.fields(name)[which];
    if (!field) throw new Error(`no field ${name}`);
    field.value = value;
    field.fire('input');
  }
}

export const stubDocument = {
  createElement: (tag: string) => new StubNode(tag),
  createElementNS: (_: string, tag: string) => new StubNode(tag),
};
