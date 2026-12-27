import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Backend, CommunitySummary } from '../data/types.ts';
import { afterLogin, mountAccount } from './account.ts';
import type { Anchor } from './anchors.ts';
import { StubNode, stubDocument } from './dom-stub.ts';
import { createLayer } from './labels.ts';
import { mountSummary } from './summary.ts';

const wait = () => new Promise((done) => setTimeout(done));

beforeEach(() => {
  vi.stubGlobal('document', stubDocument);
  vi.stubGlobal('window', { setTimeout: () => 0 });
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('ResizeObserver', class { observe() {} });
});
afterEach(() => vi.unstubAllGlobals());

describe('afterLogin', () => {
  it('keeps the form for the same account and drops it for another', () => {
    expect(afterLogin('อสม. หนึ่ง', 'อสม. หนึ่ง')).toBe('keep');
    expect(afterLogin('อสม. หนึ่ง', 'อสม. สอง')).toBe('discard');
    expect(afterLogin('', '')).toBe('discard'); // the name was never known: not safe to say it is the same
  });
});

describe('the account', () => {
  async function account(keep = false) {
    let ended = (_closed: boolean) => {};
    const out: { forced: boolean; accountClosed: boolean }[] = [];
    const names: string[] = [];
    let allow = true;
    const source = {
      fake: true,
      profile: async () => ({ display_name: 'ก', role: 'staff' }),
      signIn: async () => ({ display_name: 'ก', role: 'staff' }),
      signOut: async () => ended(false),
      onSignedOut: (fn: (closed: boolean) => void) => (ended = fn),
    } as unknown as Backend;
    const root = new StubNode('body');
    const made = mountAccount(root as unknown as HTMLElement, source, {
      loggedIn: (name) => names.push(name),
      loggedOut: (how) => {
        out.push(how);
        return keep && how.forced && !how.accountClosed;
      },
      mayLogOut: (go) => {
        if (allow) go();
      },
    });
    await wait();
    const form = root.shown().find((n) => n.tag === 'form')!;
    const dialog = root.shown().find((n) => n.tag === 'dialog')!;
    return { root, made, out, names, form, dialog, end: (closed: boolean) => ended(closed), refuse: () => (allow = false) };
  }

  it('tells the role at the page opening and takes it away with the login', async () => {
    let ended = (_closed: boolean) => {};
    const roles: (string | null)[] = [];
    const source = {
      fake: true,
      profile: async () => ({ display_name: 'ก', role: 'admin' }),
      onSignedOut: (fn: (closed: boolean) => void) => (ended = fn),
    } as unknown as Backend;
    mountAccount(new StubNode('body') as unknown as HTMLElement, source, {
      loggedIn: () => {},
      loggedOut: () => {},
      mayLogOut: () => {},
      role: (role) => roles.push(role),
    });
    await wait();
    ended(false);
    expect(roles).toEqual(['admin', null]);
  });

  it('says when the login ended by itself, and whether the account was closed', async () => {
    const a = await account();
    a.end(false);
    expect(a.out).toEqual([{ forced: true, accountClosed: false }]);
    const b = await account();
    b.end(true);
    expect(b.out).toEqual([{ forced: true, accountClosed: true }]);
  });

  it('says the user logged out by the button, and asks first', async () => {
    const a = await account();
    a.refuse();
    a.root.press('ออกจากระบบ');
    await wait();
    expect(a.out).toEqual([]);
    const b = await account();
    b.root.press('ออกจากระบบ');
    await wait();
    expect(b.out).toEqual([{ forced: false, accountClosed: false }]);
  });

  it('opens the login again when something is kept, and reports giving up', async () => {
    const a = await account(true);
    let gaveUp = 0;
    a.end(false);
    expect(a.root.textContent).toContain('ล็อกอินหมดอายุ กรุณาล็อกอินใหม่');
    a.made.ask(() => gaveUp++);
    expect(a.dialog.open).toBe(true);
    a.dialog.close();
    expect(gaveUp).toBe(1);
  });

  it('does not report giving up after a login', async () => {
    const a = await account(true);
    let gaveUp = 0;
    a.end(false);
    a.made.ask(() => gaveUp++);
    a.form.fire('submit');
    await wait();
    expect([a.names, gaveUp, a.dialog.open]).toEqual([['ก'], 0, false]);
  });
});

describe('after a save', () => {
  it('the summary is counted again', async () => {
    let total = 1;
    const source = {
      fake: true,
      summary: async (): Promise<CommunitySummary> => ({ total: total++, children: 0, working: 0, elderly: 0, unknown_age: 0 }),
    } as unknown as Backend;
    const root = new StubNode('body');
    const summary = mountSummary(root as unknown as HTMLElement, source, () => true);
    await wait();
    summary.refresh();
    await wait();
    expect(root.textContent).toContain('จำนวนประชากรทั้งหมด2คน');
  });

  it('a house takes its new number', () => {
    const anchor = { id: 'h1', no: null } as unknown as Anchor;
    const layer = createLayer(new StubNode('body') as unknown as HTMLElement, [anchor]);
    layer.setNumber('h1', '99/1');
    expect(anchor.no).toBe('99/1');
  });
});
