/* Everything the usage counter may record. The server refuses anything else,
   and the stats page takes its wording from here. */
import { ZONES } from './zones.js';

export const PAGES = { home: 'Home page', stadium: '3D stadium' };
export const DEVICES = { phone: 'Phone', tablet: 'Tablet', computer: 'Computer' };
export const SOURCES = {
  direct: 'Direct or unknown', share: 'Shared seat link', linkedin: 'LinkedIn', instagram: 'Instagram',
  whatsapp: 'WhatsApp', facebook: 'Facebook', x: 'X (Twitter)', google: 'Google', github: 'GitHub', other: 'Another site'
};
export const ACTIONS = {
  book: 'Book tickets', goal: 'Goal celebration', compare: 'Compared two seats', share: 'Opened Share',
  'send-whatsapp': 'Sent on WhatsApp', 'send-copy': 'Copied a seat link', 'send-more': 'Shared to another app',
  crowd: 'Turned the crowd on', players: 'Turned the players on', sound: 'Turned the sound on', night: 'Switched to night'
};

export const standName = (key) => {
  const [id, level] = key.split(':');
  const zone = ZONES.find((z) => z.id === id);
  return zone ? zone.name + (level ? `, ${level}` : '') : key;
};

const LISTS = { page: PAGES, device: DEVICES, source: SOURCES, action: ACTIONS };

export function allowed(name, detail) {
  if (typeof name !== 'string' || typeof detail !== 'string') return false;
  if (name === 'visit') return detail === '';
  if (Object.hasOwn(LISTS, name)) return Object.hasOwn(LISTS[name], detail);
  if (name === 'stand') {
    const [id, level, extra] = detail.split(':');
    const zone = ZONES.find((z) => z.id === id);
    if (!zone || extra !== undefined) return false;
    // only the galleries have more than one level
    return zone.tiers.length > 1 ? level === 'middle' || level === 'upper' : level === undefined;
  }
  return false;
}
