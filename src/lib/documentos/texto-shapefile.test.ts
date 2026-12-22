import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { MIME_CAPA } from "@/lib/capas-mapa";
import { extraerTexto } from "./extraer-texto";
import { areaGeodesica, leerDbf, leerShp, leerSistema, resumirCapa } from "./texto-shapefile";

type Punto = [number, number];

const GEO = 'GEOGCS["GCS_MAGNA",DATUM["D_MAGNA",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';
const tm = (nombre: string, lat0: number, lon0: number, este: number, norte: number, k: number, geo = GEO) =>
  `PROJCS["${nombre}",${geo},PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",${este}],PARAMETER["False_Northing",${norte}],` +
  `PARAMETER["Central_Meridian",${lon0}],PARAMETER["Scale_Factor",${k}],PARAMETER["Latitude_Of_Origin",${lat0}],UNIT["Meter",1.0]]`;
const NACIONAL = tm("MAGNA-SIRGAS_Origen-Nacional", 4, -73, 5_000_000, 2_000_000, 0.9992);
const BOGOTA = tm("MAGNA_Colombia_Bogota", 4.596200416666666, -74.07750791666666, 1_000_000, 1_000_000, 1);

/** Un .shp de polígonos o líneas, con un elemento por entrada. */
function shp(tipo: number, elementos: Punto[][][]): Uint8Array {
  const registros = elementos.map((partes, i) => {
    const puntos = partes.flat();
    const largo = 44 + partes.length * 4 + puntos.length * 16;
    const b = Buffer.alloc(8 + largo);
    b.writeInt32BE(i + 1, 0);
    b.writeInt32BE(largo / 2, 4);
    b.writeInt32LE(tipo, 8);
    b.writeInt32LE(partes.length, 44);
    b.writeInt32LE(puntos.length, 48);
    let desde = 0;
    partes.forEach((p, j) => {
      b.writeInt32LE(desde, 52 + j * 4);
      desde += p.length;
    });
    puntos.forEach(([x, y], j) => {
      b.writeDoubleLE(x, 52 + partes.length * 4 + j * 16);
      b.writeDoubleLE(y, 60 + partes.length * 4 + j * 16);
    });
    return b;
  });
  const encabezado = Buffer.alloc(100);
  encabezado.writeInt32BE(9994, 0);
  encabezado.writeInt32LE(tipo, 32);
  return new Uint8Array(Buffer.concat([encabezado, ...registros]));
}

function dbf(campos: [string, string, number][], filas: string[][], codificacion: BufferEncoding = "utf8"): Uint8Array {
  const encabezado = Buffer.alloc(33 + campos.length * 32);
  encabezado.writeUInt32LE(filas.length, 4);
  encabezado.writeUInt16LE(encabezado.length, 8);
  encabezado.writeUInt16LE(1 + campos.reduce((a, c) => a + c[2], 0), 10);
  campos.forEach(([nombre, tipo, largo], i) => {
    encabezado.write(nombre + tipo.padStart(12 - nombre.length, "\0"), 32 + i * 32, "latin1");
    encabezado[32 + i * 32 + 16] = largo;
  });
  encabezado[encabezado.length - 1] = 0x0d;
  const datos = filas.map((fila) =>
    Buffer.concat([
      Buffer.from(" "),
      ...fila.map((valor, i) => {
        const celda = Buffer.alloc(campos[i]![2], " ");
        celda.write(valor, codificacion);
        return celda;
      }),
    ]),
  );
  return new Uint8Array(Buffer.concat([encabezado, ...datos]));
}

/** Cuadrado en el sentido de las manecillas, como los anillos exteriores. */
const cuadrado = (x: number, y: number, lado: number): Punto[] => [[x, y], [x, y + lado], [x + lado, y + lado], [x + lado, y], [x, y]];

describe("leerSistema", () => {
  it.each([
    ["Origen Nacional", NACIONAL, [5_000_000, 2_000_000], [-73, 4]],
    ["zona Bogotá", BOGOTA, [1_000_000, 1_000_000], [-74.07750791666666, 4.596200416666666]],
    ["grados", GEO, [-75.5, 6.2], [-75.5, 6.2]],
  ] as const)("convierte a grados desde %s", (_, wkt, punto, esperado) => {
    const [lon, lat] = leerSistema(wkt)!.aGrados([...punto]);
    expect(lon).toBeCloseTo(esperado[0], 7);
    expect(lat).toBeCloseTo(esperado[1], 7);
  });

  it("no reconoce un .prj que no es WKT", () => {
    expect(leerSistema("cualquier cosa")).toBeNull();
  });
});

describe("areaGeodesica", () => {
  it("mide el elipsoide completo", () => {
    // Superficie de GRS 80: 510.065.621,7 km².
    const mundo: Punto[] = [[-180, -90], [-180, 90], [180, 90], [180, -90], [-180, -90]];
    expect(areaGeodesica([mundo]) / 1e6).toBeCloseTo(510_065_621.7, 0);
  });
});

describe("resumirCapa", () => {
  const base = { nombre: "Area", dbf: null, prj: NACIONAL, cpg: null };

  it("mide el área en el plano y sobre el terreno, y resta los huecos", () => {
    const hueco = cuadrado(5_000_200, 2_000_200, 100).reverse();
    const texto = resumirCapa({ ...base, shp: shp(5, [[cuadrado(5_000_000, 2_000_000, 1_000), hueco]]) });
    expect(texto).toContain("Contenido: 1 polígono");
    expect(texto).toContain("ArcGIS y QGIS: 99 ha");
    // En el meridiano central la escala es 0,9992: el terreno mide 99 / 0,9992².
    const terreno = Number(texto.match(/sobre el terreno: ([\d,]+) ha/)![1]!.replace(",", "."));
    expect(terreno).toBeCloseTo(99 / 0.9992 ** 2, 2);
    expect(texto).toMatch(/Centro .*latitud 4\.0045\d+, longitud -72\.9954\d+/);
    expect(texto).not.toContain("fuera de Colombia");
  });

  it("mide líneas", () => {
    const texto = resumirCapa({ ...base, prj: BOGOTA, shp: shp(3, [[[[1_000_000, 1_000_000], [1_000_000, 1_002_000]]]]) });
    expect(texto).toContain("Longitud total: 2 km");
  });

  it("sin .prj no ubica ni mide la capa", () => {
    const texto = resumirCapa({ ...base, prj: null, shp: shp(5, [[cuadrado(-73, 4, 0.01)]]) });
    expect(texto).toContain("falta el archivo .prj");
    expect(texto).not.toMatch(/Área total|latitud/);
  });

  it("avisa si la capa cae fuera de Colombia o usa un datum antiguo", () => {
    const antiguo = tm("Bogota_Zone", 4.599, -74.08, 1_000_000, 1_000_000, 1, GEO.replace("D_MAGNA", "D_Bogota"));
    expect(resumirCapa({ ...base, prj: antiguo, shp: shp(5, [[cuadrado(1_000_000, 1_000_000, 10)]]) })).toContain("cientos de metros");
    expect(resumirCapa({ ...base, prj: GEO, shp: shp(5, [[cuadrado(2, 48, 0.01)]]) })).toContain("fuera de Colombia");
  });

  it("avisa si las coordenadas no son del sistema declarado", () => {
    const texto = resumirCapa({ ...base, prj: GEO, shp: shp(5, [[cuadrado(5_000_000, 2_000_000, 100)]]) });
    expect(texto).toContain("no corresponden a ese sistema");
    expect(texto).not.toContain("Área total");
  });

  it("recorta la tabla de una capa con muchos elementos", () => {
    const texto = resumirCapa({ ...base, shp: shp(5, Array.from({ length: 70 }, () => [cuadrado(5_000_000, 2_000_000, 10)])) });
    expect(texto).toContain("primeros 60 de 70 elementos");
    expect(texto).not.toContain("| 61 |");
  });
});

describe("leerShp y leerDbf", () => {
  it("rechaza un .shp que no lo es", () => {
    expect(() => leerShp(new Uint8Array(200))).toThrow();
  });

  it.each([["utf8", "UTF-8"], ["latin1", "ISO 8859-1"], ["latin1", null], ["utf8", null]] as const)("lee tildes en %s con .cpg %s", (codificacion, cpg) => {
    const tabla = leerDbf(dbf([["MUNICIPIO", "C", 20], ["FECHA", "D", 8]], [["Apía", "20260131"]], codificacion), cpg);
    expect(tabla).toEqual({ columnas: ["MUNICIPIO", "FECHA"], filas: [["Apía", "2026-01-31"]], total: 1 });
  });
});

describe("extraerTexto con una capa", () => {
  const extraer = async (archivos: Record<string, Uint8Array | string>) => {
    const zip = new JSZip();
    for (const [nombre, contenido] of Object.entries(archivos)) zip.file(nombre, contenido);
    return extraerTexto({ nombre: "Area.zip", mimeType: MIME_CAPA, contenido: await zip.generateAsync({ type: "uint8array" }) });
  };

  it("junta la geometría con sus atributos", async () => {
    const { estado, texto } = await extraer({
      "Area.shp": shp(5, [[cuadrado(5_000_000, 2_000_000, 1_000)]]),
      "Area.dbf": dbf([["MUNICIPIO", "C", 20]], [["Apía"]]),
      "Area.prj": NACIONAL,
    });
    expect(estado).toBe("texto");
    expect(texto).toMatch(/\| 1 \| 100,\d+ ha \| Apía \|/);
  });

  it("marca como dañado un .zip sin .shp", async () => {
    expect((await extraer({ "Area.dbf": "x" })).estado).toBe("danado");
  });
});
