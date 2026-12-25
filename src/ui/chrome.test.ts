import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import type { MapData } from '../map/types.ts';
import { LEGEND, legendOpen, roofCount } from './chrome.ts';

const map = data as unknown as MapData;

describe('roofCount', () => {
  it('counts every house in the map file', () => {
    expect(roofCount(map)).toBe(data.houses.length);
  });
});

describe('LEGEND', () => {
  it('lists the ten symbols in the order the user gave', () => {
    expect(LEGEND.map(([, label]) => label)).toEqual([
      'วัด', 'ธนาคาร', 'บ้าน อสม.', 'บ้านผู้ใหญ่บ้าน หมู่ 11', 'ร้านค้า', 'โรงเรียน', 'บ้าน', 'ตึกแถว', 'คลินิก', 'ร้านเสริมสวย',
    ]);
    expect(LEGEND.map(([icon]) => icon)).toEqual([
      'temple', 'bank', 'volunteer', 'village_head', 'shop', 'school', 'house', 'rowhouse', 'clinic', 'salon',
    ]);
  });
});

describe('legendOpen', () => {
  it('starts open on a computer and folded on a phone, either way up', () => {
    expect(legendOpen(1280, 720)).toBe(true);
    expect(legendOpen(390, 844)).toBe(false);
    expect(legendOpen(844, 390)).toBe(false);
  });
});
