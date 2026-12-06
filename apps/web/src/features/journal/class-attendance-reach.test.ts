import { describe, expect, it } from 'vitest';
import { createI18n } from '@/i18n/i18n';
import { reachText } from './class-attendance-reach';

const soat = (n: number) => ({ soat: n, start: 480 + n * 55 });
/** A column with no soat of the bell schedule, named by its start (11:00). */
const unnumbered = { soat: null, start: 660 };
const later = { soat: null, start: 720 };

const words = (language: 'uz' | 'ru' | 'en', columns: Parameters<typeof reachText>[1]) =>
  reachText(createI18n(language).t, columns);

// Task 11.51 (`07`, Class attendance, Reasons; the design file: the line of the reason's reach).
describe('the line of the reason’s reach', () => {
  it('names one, two and three soats in Uzbek as the frame writes them', () => {
    expect(words('uz', [soat(3)])).toBe('Sabab 3-soatga tegishli');
    expect(words('uz', [soat(2), soat(4)])).toBe('Sabab 2- va 4-soatlarga tegishli');
    expect(words('uz', [soat(2), soat(3), soat(4)])).toBe('Sabab 2-, 3- va 4-soatlarga tegishli');
  });

  it('names them in Russian, with "ко" before a first 2 and "к" otherwise', () => {
    expect(words('ru', [soat(3)])).toBe('Причина относится к 3-му уроку');
    expect(words('ru', [soat(2)])).toBe('Причина относится ко 2-му уроку');
    expect(words('ru', [soat(1), soat(3)])).toBe('Причина относится к 1-му и 3-му урокам');
    expect(words('ru', [soat(2), soat(3), soat(4)])).toBe(
      'Причина относится ко 2-му, 3-му и 4-му урокам',
    );
  });

  it('names them in English as `07` does', () => {
    expect(words('en', [soat(3)])).toBe('The reason covers lesson 3');
    expect(words('en', [soat(2), soat(4)])).toBe('The reason covers lessons 2 and 4');
    expect(words('en', [soat(2), soat(3), soat(4)])).toBe('The reason covers lessons 2, 3 and 4');
  });

  it('names a lesson with no soat by its start, alone and in a list', () => {
    expect(words('uz', [unnumbered])).toBe('Sabab 11:00 dagi darsga tegishli');
    expect(words('ru', [unnumbered])).toBe('Причина относится к уроку в 11:00');
    expect(words('en', [unnumbered])).toBe('The reason covers the lesson at 11:00');
    expect(words('uz', [soat(2), soat(3), unnumbered])).toBe(
      'Sabab 2- va 3-soatlarga va 11:00 dagi darsga tegishli',
    );
    expect(words('ru', [soat(2), unnumbered, later])).toBe(
      'Причина относится ко 2-му уроку и к урокам в 11:00 и 12:00',
    );
    expect(words('en', [soat(2), soat(3), unnumbered])).toBe(
      'The reason covers lessons 2 and 3 and the lesson at 11:00',
    );
  });
});
