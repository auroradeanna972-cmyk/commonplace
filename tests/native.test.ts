import { describe, expect, it } from 'vitest';
import { inAndroidApp, inWindowsApp, readShared, saveInApp } from '../src/app/native';
import { afterEach, vi } from 'vitest';

// Made-up shares only.
describe('things shared to the Android app', () => {
  it('turns shared words into a note, the page title first when a browser shares a link', () => {
    expect(readShared(JSON.stringify({ text: 'https://example.com/a', subject: 'A made-up article' }))).toEqual({ kind: 'text', text: 'A made-up article\nhttps://example.com/a' });
    expect(readShared(JSON.stringify({ text: 'A made-up article https://example.com/a', subject: 'A made-up article' }))).toEqual({
      kind: 'text',
      text: 'A made-up article https://example.com/a',
    });
    expect(readShared(JSON.stringify({ text: '  Just a thought  ' }))).toEqual({ kind: 'text', text: 'Just a thought' });
  });

  it("takes a photo only from the app's own address", () => {
    expect(readShared(JSON.stringify({ photo: 'https://appassets.androidplatform.net/shared/x.jpg', name: 'x.jpg', text: 'Allotment' }))).toEqual({
      kind: 'photo',
      url: 'https://appassets.androidplatform.net/shared/x.jpg',
      name: 'x.jpg',
      caption: 'Allotment',
    });
    expect(readShared(JSON.stringify({ photo: 'https://elsewhere.example/x.jpg' }))).toBeNull();
  });

  it('ignores nothing, blanks and garbled messages', () => {
    expect(readShared('')).toBeNull();
    expect(readShared('{not json')).toBeNull();
    expect(readShared(JSON.stringify({ text: '   ' }))).toBeNull();
  });

  it('does nothing on the website', () => {
    expect(inAndroidApp()).toBe(false);
    expect(saveInApp('a.json', 'application/json', '{}')).toBe(false);
  });
});

describe('the Windows app', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is known by the flag its window sets, and nothing else', () => {
    expect(inWindowsApp()).toBe(false);
    vi.stubGlobal('window', { __COMMONPLACE_WINDOWS__: 'yes' });
    expect(inWindowsApp()).toBe(false);
    vi.stubGlobal('window', { __COMMONPLACE_WINDOWS__: true });
    expect(inWindowsApp()).toBe(true);
    expect(inAndroidApp()).toBe(false);
  });
});
