// Темы пособия «10 из 10: Математическая грамотность. ЕНТ 2027» и банки заданий.
// Банк темы N лежит в server/book-bank/topic-NN.json (для темы 1 его создаёт scripts/gen-book-topic1.mjs). Темы без банка в боте пока не показываются.
import fs from 'node:fs';
export const BOOK_TOPICS = [
  { short: 'Логика с числами', title: 'Логические задания с числовыми значениями' },
  { short: 'Текстовые задачи', title: 'Текстовые задачи: уравнения и буквенные выражения' },
  { short: 'Проценты, диаграммы', title: 'Проценты. Круговые и столбчатые диаграммы' },
  { short: 'Среднее, медиана', title: 'Среднее арифметическое, размах, медиана и мода' },
  { short: 'Вероятность', title: 'Таблицы, множества, комбинаторика, вероятность' },
  { short: 'Зависимости величин', title: 'Изменение одной величины в зависимости от другой' },
  { short: 'Последовательности', title: 'Последовательности и анализ данных в таблицах' },
  { short: 'Геометрия', title: 'Геометрические и нестандартные задачи' },
  { short: 'Площади фигур', title: 'Площадь и периметр фигур' },
  { short: 'Поверхность тел', title: 'Площадь поверхности геометрических тел' },
];


const bankPath = (n) => new URL(`./book-bank/topic-${String(n).padStart(2, '0')}.json`, import.meta.url);
const cache = new Map();
/** Банк заданий темы n или null, если он ещё не создан. */
export function getBank(n) {
  if (cache.has(n)) return cache.get(n);
  let bank = null;
  try { bank = JSON.parse(fs.readFileSync(bankPath(n), 'utf8')); } catch { bank = null; }
  cache.set(n, bank);
  return bank;
}
export const TEST_SIZE = 10;

/* Код для открытия следующего теста: буквы верных ответов к заданиям «Тренируемся» темы N в пособии, по порядку.
   BOOK_KEYS[N] открывает тест N+1 (вместе с результатом 8+ из 10 в тесте N). Должны совпадать с ответами внизу страниц пособия. */
export const BOOK_KEYS = { 1: 'CBDDCB', 2: 'DBCDCA', 3: 'BCCDBB', 4: 'BCDC', 5: 'ABACBB', 6: 'BCABBA', 7: 'ACBBBC', 8: 'BCBDAB', 9: 'BCBB', 10: 'BCBBCB' };
