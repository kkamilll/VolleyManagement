import { describe, expect, it } from 'vitest';
import { safeUrl } from '@/lib/safe-url';
import { getGoogleMapsUrl } from '@/lib/maps';

describe('safeUrl', () => {
  it('accepts http(s), mailto, tel and relative paths', () => {
    expect(safeUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(safeUrl('http://example.com')).toBe('http://example.com');
    expect(safeUrl('mailto:team@example.com')).toBe('mailto:team@example.com');
    expect(safeUrl('tel:+48123456789')).toBe('tel:+48123456789');
    expect(safeUrl('/events')).toBe('/events');
    expect(safeUrl('#top')).toBe('#top');
  });

  it('blocks script-capable schemes', () => {
    expect(safeUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeUrl('  JavaScript:alert(1)')).toBeUndefined();
    expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(safeUrl('vbscript:msgbox')).toBeUndefined();
  });

  it('blocks protocol-relative URLs', () => {
    expect(safeUrl('//evil.example.com')).toBeUndefined();
  });

  it('allows media data URLs only', () => {
    expect(safeUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    expect(safeUrl('data:video/mp4;base64,AAAA')).toBe('data:video/mp4;base64,AAAA');
    expect(safeUrl('data:image/svg+xml;base64,AAAA')).toBeUndefined();
  });

  it('upgrades bare domains to https', () => {
    expect(safeUrl('youtube.com/watch?v=1')).toBe('https://youtube.com/watch?v=1');
  });

  it('returns undefined for empty or garbage input', () => {
    expect(safeUrl('')).toBeUndefined();
    expect(safeUrl('   ')).toBeUndefined();
    expect(safeUrl(null)).toBeUndefined();
    expect(safeUrl('not a url')).toBeUndefined();
  });
});

describe('getGoogleMapsUrl', () => {
  it('prefers an explicit pin URL and adds https when missing', () => {
    expect(getGoogleMapsUrl('Hala', 'https://maps.app.goo.gl/x')).toBe('https://maps.app.goo.gl/x');
    expect(getGoogleMapsUrl('Hala', 'maps.app.goo.gl/x')).toBe('https://maps.app.goo.gl/x');
  });

  it('builds an encoded search URL from the address', () => {
    expect(getGoogleMapsUrl('Hala Sportowa, Luboń')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Hala%20Sportowa%2C%20Lubo%C5%84'
    );
  });

  it('returns null without any location', () => {
    expect(getGoogleMapsUrl()).toBeNull();
    expect(getGoogleMapsUrl('  ', '  ')).toBeNull();
  });
});
