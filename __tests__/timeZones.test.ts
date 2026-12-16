import { canonicalZone, gmtOffsetLabel, searchTimeZones, TIME_ZONES, zoneDisplayName } from '@/domain/timeZones';
import { isValidTimeZone } from '@/domain/time';

const JAN = Date.UTC(2026, 0, 15, 12);
const JUL = Date.UTC(2026, 6, 15, 12);

describe('time zones', () => {
  it('lists every world zone, all valid', () => {
    expect(TIME_ZONES.length).toBeGreaterThan(400);
    for (const z of TIME_ZONES) expect(isValidTimeZone(z.id)).toBe(true);
  });

  it('labels offsets, including half hours and daylight saving', () => {
    expect(gmtOffsetLabel('Asia/Kolkata', JAN)).toBe('GMT+5:30');
    expect(gmtOffsetLabel('Asia/Kathmandu', JAN)).toBe('GMT+5:45');
    expect(gmtOffsetLabel('Europe/London', JAN)).toBe('GMT');
    expect(gmtOffsetLabel('Europe/London', JUL)).toBe('GMT+1');
    expect(gmtOffsetLabel('America/New_York', JAN)).toBe('GMT-5');
  });

  it('finds zones by city, country, nearby city and offset', () => {
    expect(searchTimeZones('kolkata')[0].id).toBe('Asia/Kolkata');
    expect(searchTimeZones('India')[0].id).toBe('Asia/Kolkata');
    expect(searchTimeZones('mumbai')[0].id).toBe('Asia/Kolkata');
    expect(searchTimeZones('glasgow')[0].id).toBe('Europe/London');
    expect(searchTimeZones('sao paulo')[0].id).toBe('America/Sao_Paulo');
    expect(searchTimeZones('gmt+5:30', JAN).map((z) => z.id)).toContain('Asia/Kolkata');
    expect(searchTimeZones('+4', JAN).map((z) => z.id)).toContain('Asia/Dubai');
    expect(searchTimeZones('').length).toBe(TIME_ZONES.length);
  });

  it('shows friendly names', () => {
    expect(zoneDisplayName('Asia/Kolkata')).toBe('Kolkata, India');
    expect(zoneDisplayName('Asia/Calcutta')).toBe('Kolkata, India');
    expect(canonicalZone('Asia/Calcutta')).toBe('Asia/Kolkata');
    expect(canonicalZone('Etc/UTC')).toBe('UTC');
    expect(zoneDisplayName('Mars/Olympus')).toBe('Mars/Olympus');
  });
});
