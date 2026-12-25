/** Where `value` is in a list that goes up, or the last one below it (-1: none). */
export function searchSorted(list: readonly number[], value: number): number {
	let from = 0;
	let to = list.length - 1;
	while (from <= to) {
		const middle = (from + to) >> 1;
		if (list[middle] === value) return middle;
		if (list[middle] < value) from = middle + 1;
		else to = middle - 1;
	}
	return to;
}
