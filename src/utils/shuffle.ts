/**
 * Xáo trộn mảng theo thuật toán Fisher-Yates.
 * Trả về mảng mới, không làm thay đổi mảng gốc, không lặp và không sót phần tử.
 */
export function shuffleArray<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}
