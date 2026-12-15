// En Enter je en dogodek. Naslednji zapis uporabi stanje, potrjeno s prejšnjim.
export function scanQueue(send: (code:string,stamp:string)=>Promise<string>, refresh:()=>Promise<void>) {
  const queue:string[] = [];
  let running = false;
  return async (code:string, stamp:string) => {
    queue.push(code);
    if (running) return;
    running = true;
    try {
      do {
        while (queue.length) {
          stamp = await send(queue[0], stamp);
          queue.shift();
        }
        await refresh();
      } while (queue.length);
    } catch (error) {
      const remaining = queue.splice(0);
      throw new Error(remaining.length
        ? `Nepotrjeni skeni (${remaining.length}): ${remaining.join(', ')}. Pred ponovitvijo preveri količine.`
        : 'Osvežitev ni uspela. Preveri shranjene količine.', {cause:error});
    } finally {
      running = false;
    }
  };
}
