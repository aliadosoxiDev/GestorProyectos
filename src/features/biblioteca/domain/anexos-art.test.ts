import { describe, expect, it } from "vitest";
import { clasificarAnexoArtOxiR, extraerEnlacesArtOxiR, ORIGEN_ART } from "./anexos-art";

const HTML_EJEMPLO = `
<main>
  <ul>
    <li><a href="/sites/default/files/inline-files/resolucion-conjunta-n.-2969-de-2026.pdf" data-entity-uuid="uuid-res">Resolución conjunta ART - DNP No. 2969 de 2026</a></li>
    <li><a href="/sites/default/files/inline-files/manual-operativo-obras-por-impuestos-para-la-reconstruccion-oxi-r---v-1.0.pdf" data-entity-uuid="uuid-manual">Manual Operativo de Obras por Impuestos para la Reconstrucción</a></li>
  </ul>
  <dl class="ckeditor-accordion">
    <dt><strong>Anexos</strong></dt>
    <dd>
      <ul>
        <li><a href="/sites/default/files/inline-files/anexo-1.-requisitos-generales-y-especificos-para-la-viabilidad-de-proyectos-oxi-para-la-reconstruccion---oxi-r.pdf" data-entity-uuid="uuid-a1">Anexo 1. Requisitos generales y específicos para la viabilidad de proyectos OxI para la Reconstrucción - OXI-R</a></li>
        <li><a href="/sites/default/files/inline-files/anexo-2.-metodologia.pdf" data-entity-uuid="uuid-a2">Anexo 2. Metodologi\u0301a de distribucio\u0301n del cupo OXI-R</a></li>
        <li><a href="/sites/default/files/inline-files/anexo-5.-lista-verificacion-requisitos-habilitantes-art-oxi-r-prefactibilidad-fiducia-y-convenio.xlsx" data-entity-uuid="uuid-a5">Anexo 5. Lista verificación requisitos habilitantes ART OxI-R Prefactibilidad Fiducia y Convenio</a></li>
        <li><a href="/sites/default/files/inline-files/anexo-6.-lista-verificacion-requisitos-habilitantes-art-oxi-r--factibilidad-fiducia-y-convenio.xlsx" data-entity-uuid="uuid-a6">Anexo 6. Lista verificación requisitos habilitantes ART OxI-R &nbsp;Factibilidad Fiducia y Convenio</a></li>
        <li><a href="/sites/default/files/inline-files/anexo-7a.-cartilla.pdf">Anexo 7A. Cartilla de diligenciamiento Matriz de riesgos Rubro Contingente OXI-R</a></li>
        <li><a href="/sites/default/files/inline-files/anexo-9.-formato-carta-presentacion-proyecto-en-prefactibilidad-oxi-r-fiducia-y-convenio.docx">Anexo 9. Formato carta presentación proyecto en PreFactibilidad OxI-R Fiducia y Convenio</a></li>
        <li><a href="/sites/default/files/inline-files/anexo-10.-formato-carta-presentacion-proyecto-en-factibilidad-oxi-r-fiducia-y-convenio.docx">Anexo 10. Formato carta presentación proyecto en Factibilidad OxI-R Fiducia y Convenio</a></li>
        <li><a href="/sites/default/files/inline-files/anexo-11.-solicitud-vinculacion-fiducia.docx">Anexo 11. Formato solicitud de vinculación impuesto Fiducia (individual y conjunta) OxI-R</a></li>
        <li><a href="/sites/default/files/inline-files/anexo-12.-manifestacion-convenio.docx">Anexo 12. Formato manifestación de interés persona jurídica - &nbsp;Convenio (Individual y Conjunta) OxI-R</a></li>
        <li><a href="/sites/default/files/inline-files/anexo-19.-formato-nuevo.xlsx">Anexo 19. Formato nuevo de seguimiento OXI-R</a></li>
      </ul>
    </dd>
  </dl>
</main>
<footer>
  <a href="/sites/default/files/inline-files/certificado-de-usabilidad-y-accesibilidad-web.pdf">Accesibilidad</a>
  <a href="https://externo.ejemplo.com/anexo-99.pdf">Anexo 99. Enlace externo</a>
</footer>
`;

describe("parser y clasificador de anexos OXI-R de la ART", () => {
  it("extrae resolución, manual y anexos del acordeón, ignorando enlaces del pie o externos", () => {
    const enlaces = extraerEnlacesArtOxiR(HTML_EJEMPLO);

    expect(enlaces).toHaveLength(12);
    expect(enlaces.map((e) => e.archivo)).not.toContain("certificado-de-usabilidad-y-accesibilidad-web.pdf");
    expect(enlaces.map((e) => e.archivo)).not.toContain("anexo-99.pdf");
    expect(enlaces[0]).toMatchObject({
      url: `${ORIGEN_ART}/sites/default/files/inline-files/resolucion-conjunta-n.-2969-de-2026.pdf`,
      entidadId: "uuid-res",
      esAnexo: false,
    });
    // Normaliza Unicode (NFD -> NFC) y limpia &nbsp;
    expect(enlaces.find((e) => e.entidadId === "uuid-a2")?.titulo).toBe("Anexo 2. Metodología de distribución del cupo OXI-R");
    expect(enlaces.find((e) => e.entidadId === "uuid-a6")?.titulo).not.toContain("\u00a0");
    expect(enlaces.find((e) => e.entidadId === "uuid-a6")?.titulo).not.toMatch(/\s{2,}/);
  });

  it("conserva los slugs del repositorio para manual y anexos 5 y 6", () => {
    const enlaces = extraerEnlacesArtOxiR(HTML_EJEMPLO);
    const clasificados = enlaces.map(clasificarAnexoArtOxiR);

    expect(clasificados.find((c) => c.slug === "manual-operativo-oxi-r")).toMatchObject({
      categoria: "normativa",
      version: "1.0",
      modalidades: ["oxi_reconstruccion"],
      opciones: null,
      fases: null,
    });
    expect(clasificados.find((c) => c.slug === "anexo-5-oxi-r-lista-habilitantes-prefactibilidad")).toMatchObject({
      categoria: "listas",
      modalidades: ["oxi_reconstruccion"],
      opciones: null,
      fases: ["prefactibilidad"],
    });
    expect(clasificados.find((c) => c.slug === "anexo-6-oxi-r-lista-habilitantes-factibilidad")).toMatchObject({
      categoria: "listas",
      modalidades: ["oxi_reconstruccion"],
      opciones: null,
      fases: ["factibilidad"],
    });
  });

  it("asigna opciones, fases y compatibilidad con formatos de cartas OXI-R", () => {
    const enlaces = extraerEnlacesArtOxiR(HTML_EJEMPLO);
    const porSlug = new Map(enlaces.map((e) => {
      const c = clasificarAnexoArtOxiR(e);
      return [c.slug, c] as const;
    }));

    expect(porSlug.get("anexo-7a-oxi-r-cartilla-matriz-riesgos")?.categoria).toBe("normativa");
    expect(porSlug.get("anexo-11-oxi-r-solicitud-vinculacion-fiducia")?.opciones).toEqual(["fiducia"]);
    expect(porSlug.get("anexo-12-oxi-r-manifestacion-interes-juridica")?.opciones).toEqual(["convenio"]);

    // Compatibles con `FORMATOS` en `src/features/formatos/domain/catalogo.ts`
    const anexo9 = porSlug.get("anexo-9-oxi-r-carta-prefactibilidad");
    expect(anexo9).toMatchObject({ categoria: "plantillas", modalidades: ["oxi_reconstruccion"], fases: ["prefactibilidad"] });
    expect(anexo9?.titulo).toMatch(/carta/i);

    const anexo10 = porSlug.get("anexo-10-oxi-r-carta-factibilidad");
    expect(anexo10).toMatchObject({ categoria: "plantillas", modalidades: ["oxi_reconstruccion"], fases: ["factibilidad"] });
    expect(anexo10?.titulo).toMatch(/carta/i);

    // Anexo futuro no catalogado todavía
    const anexo19 = [...porSlug.values()].find((c) => c.slug.startsWith("anexo-19-oxi-r-"));
    expect(anexo19).toMatchObject({ categoria: "plantillas", modalidades: ["oxi_reconstruccion"] });
  });
});
