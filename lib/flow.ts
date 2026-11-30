export type FlowRole = {
  passed: boolean;
  here: boolean;
  next: boolean;
  destination: boolean;
};

/** Which stations on the drawn route are behind, current, next, or the destination. */
export function flowRoles(input: {
  count: number;
  here: number | null;
  next: number | null;
  destination: number | null;
}): FlowRole[] {
  const passedUntil = input.here ?? input.next;
  return Array.from({ length: input.count }, (_, index) => ({
    passed: passedUntil !== null && index < passedUntil,
    here: input.here === index,
    next: input.next === index && input.next !== input.here,
    destination: input.destination === index,
  }));
}
