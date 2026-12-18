/** Lee el cuerpo sin pasar de `max` bytes: corta antes de llenar la memoria con un archivo desmedido. */
export async function leerConTope(res: Response, archivo: string, max: number): Promise<Uint8Array> {
  const declarado = Number(res.headers.get("content-length"));
  if (declarado > max) {
    await res.body?.cancel();
    throw new Error(`El archivo ${archivo} supera el límite de ${Math.round(max / 1024 / 1024)} MB`);
  }
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const trozos: Uint8Array[] = [];
  let total = 0;
  const lector = res.body.getReader();
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await lector.cancel();
      throw new Error(`El archivo ${archivo} supera el límite de ${Math.round(max / 1024 / 1024)} MB`);
    }
    trozos.push(value);
  }
  const contenido = new Uint8Array(total);
  let offset = 0;
  for (const t of trozos) {
    contenido.set(t, offset);
    offset += t.byteLength;
  }
  return contenido;
}
