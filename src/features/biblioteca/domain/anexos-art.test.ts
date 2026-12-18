import { describe, expect, it } from "vitest";
import {
  clasificarAnexoArtOxiR,
  clasificarAnexoArtOxiTradicional,
  extraerEnlacesArtOxiR,
  extraerEnlacesArtOxiTradicional,
  ORIGEN_ART,
} from "./anexos-art";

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

const HTML_OXI_TRADICIONAL = `
<main>
  <p>Resolución 2411 de 2020 "Por la cual se adopta el Manual Operativo de Obras por Impuestos" - <a href="https://www.renovacionterritorio.gov.co/sites/default/files/2026-02/Resolusion_2411_2020.pdf" target="_blank">Descargar</a></p>
  <p>Acta No. 4 de 2026: Actualización Manual Operativo Obras por Impuestos ART - DNP Agosto 2026 - <a href="/sites/default/files/inline-files/acta-no.-4-de-2026.pdf">Descargar</a><br>Manual Operativo Obras por Impuestos - Versión 6 - <a href="/sites/default/files/inline-files/manual-operativo-obras-por-impuestos-vs-6.0.pdf" data-entity-uuid="uuid-man-oxi">Descargar</a></p>
  <p><strong>Anexos:</strong></p>
  <ul>
    <li>Anexo 1. Requisitos generales y específicos para la viabilidad de proyectos - Agosto 2026 - <a href="/sites/default/files/inline-files/anexo-1.pdf">Descargar</a></li>
    <li>Anexo 5. Instructivo Operativo PIIP - <a href="/sites/default/files/inline-files/anexo-5.pdf">Descargar</a></li>
    <li>Anexo 6. Formato carta presentación prefactibilidad - Fiducia - Diciembre 2025 - <a href="/sites/default/files/inline-files/Anexo%206.docx">Descargar</a></li>
    <li>Anexo 7. Lista de verificación requisitos habilitantes ART proyectos en prefactibilidad - Fiducia - Agosto 2026 - <a href="/sites/default/files/inline-files/anexo-7.xlsx">Descargar</a></li>
    <li>Anexo 8. Matriz análisis de riesgos proyectos Obras por Impuestos - <a href="/sites/default/files/inline-files/anexo-8.xlsx">Descargar</a></li>
    <li>Anexo 10. Lista verificación requisitos habilitantes ART proyectos en Factibilidad - Fiducia - Agosto 2026 - <a href="/sites/default/files/inline-files/anexo-10.xlsx">Descargar</a></li>
    <li>Anexo 11. Formato carta presentación factibilidad Fiducia - Diciembre 2025 - <a href="/sites/default/files/inline-files/Anexo%2011.docx">Descargar</a></li>
    <li>Anexo 13. Modelo de estructura de costos - Fiducia - <a href="/sites/default/files/inline-files/anexo-13.docx">Descargar</a></li>
    <li>Anexo 14. Guía presentación solicitud vinculación plataforma – Fiducia - <a href="/sites/default/files/2025-04/Guia.pdf">Descargar</a></li>
    <li>Anexo 19. Formato carta presentación Prefactibilidad - Convenio - Diciembre 2025 - <a href="/sites/default/files/inline-files/Anexo%2019.docx">Descargar</a></li>
    <li>Anexo 20. Lista verificación requisitos habilitantes ART proyectos en prefactibilidad - Convenio - Agosto 2026 - <a href="/sites/default/files/inline-files/anexo-20.xlsx">Descargar</a></li>
    <li>Anexo 21. Lista verificación requisitos habilitantes ART proyectos en factibilidad - Convenio - Agosto 2026 - <a href="/sites/default/files/inline-files/anexo-21.xlsx">Descargar</a></li>
    <li>Anexo 22. Formato carta presentación factibilidad - Convenio - Diciembre 2025 - <a href="/sites/default/files/inline-files/Anexo%2022.docx">Descargar</a></li>
    <li>Anexo 23. Modelo estructura de costos - Convenio - <a href="/sites/default/files/inline-files/anexo-23.docx">Descargar</a></li>
    <li>Anexo 30. Principales facultades y competencias actores Obras por Impuestos - <a href="/sites/default/files/inline-files/anexo-30.pdf">Descargar</a></li>
  </ul>
</main>
<footer>
  <a href="/sites/default/files/inline-files/certificado-de-usabilidad-y-accesibilidad-web.pdf">Accesibilidad</a>
</footer>
`;

describe("parser y clasificador de anexos OXI tradicional de la ART", () => {
  it("extrae resolución, actas, manual y anexos del formato '<Título> - Descargar'", () => {
    const enlaces = extraerEnlacesArtOxiTradicional(HTML_OXI_TRADICIONAL);

    expect(enlaces).toHaveLength(18);
    expect(enlaces[0]).toMatchObject({
      url: `${ORIGEN_ART}/sites/default/files/2026-02/Resolusion_2411_2020.pdf`,
      esAnexo: false,
    });
    expect(enlaces.find((e) => e.entidadId === "uuid-man-oxi")?.titulo).toBe("Manual Operativo Obras por Impuestos - Versión 6");
    // Limpia semirrayas del título (regla de textos visibles)
    expect(enlaces.find((e) => e.archivo === "Guia.pdf")?.titulo).toBe(
      "Anexo 14. Guía presentación solicitud vinculación plataforma - Fiducia",
    );
  });

  it("conserva los 15 slugs del repositorio para reemplazar las copias estáticas sin duplicar", () => {
    const enlaces = extraerEnlacesArtOxiTradicional(HTML_OXI_TRADICIONAL);
    const porSlug = new Map(enlaces.map((e) => {
      const c = clasificarAnexoArtOxiTradicional(e);
      return [c.slug, c] as const;
    }));

    expect(porSlug.get("resolucion-2411-2020-oxi")?.categoria).toBe("normativa");
    expect(porSlug.get("acta-4-2026-manual-oxi")).toMatchObject({ categoria: "normativa", version: "ago. 2026" });
    expect(porSlug.get("manual-operativo-oxi")).toMatchObject({
      categoria: "normativa",
      version: "6",
      modalidades: ["oxi_tradicional"],
    });
    expect(porSlug.get("anexo-1-requisitos-viabilidad")).toMatchObject({ categoria: "normativa", version: "ago. 2026" });
    expect(porSlug.get("anexo-5-instructivo-piip")?.categoria).toBe("normativa");
    expect(porSlug.get("anexo-6-carta-prefactibilidad-fiducia")).toMatchObject({
      categoria: "plantillas",
      opciones: ["fiducia"],
      fases: ["prefactibilidad"],
      version: "dic. 2025",
    });
    expect(porSlug.get("anexo-7-lista-habilitantes-prefactibilidad")).toMatchObject({
      categoria: "listas",
      opciones: ["fiducia"],
      fases: ["prefactibilidad"],
    });
    expect(porSlug.get("anexo-8-matriz-riesgos")?.categoria).toBe("plantillas");
    expect(porSlug.get("anexo-10-lista-habilitantes-factibilidad")).toMatchObject({
      categoria: "listas",
      opciones: ["fiducia"],
      fases: ["factibilidad"],
    });
    expect(porSlug.get("carta-presentacion-factibilidad")).toMatchObject({
      categoria: "plantillas",
      opciones: ["fiducia"],
      fases: ["factibilidad"],
    });
    expect(porSlug.get("anexo-13-estructura-costos-fiducia")).toMatchObject({
      categoria: "plantillas",
      opciones: ["fiducia"],
    });
    expect(porSlug.get("guia-vinculacion-plataforma")).toMatchObject({
      categoria: "normativa",
      opciones: ["fiducia"],
    });
    expect(porSlug.get("anexo-19-carta-prefactibilidad-convenio")).toMatchObject({
      categoria: "plantillas",
      opciones: ["convenio"],
      fases: ["prefactibilidad"],
    });
    expect(porSlug.get("anexo-20-lista-habilitantes-prefactibilidad-convenio")).toMatchObject({
      categoria: "listas",
      opciones: ["convenio"],
      fases: ["prefactibilidad"],
    });
    expect(porSlug.get("anexo-21-lista-habilitantes-factibilidad-convenio")).toMatchObject({
      categoria: "listas",
      opciones: ["convenio"],
      fases: ["factibilidad"],
    });
    expect(porSlug.get("anexo-22-carta-factibilidad-convenio")).toMatchObject({
      categoria: "plantillas",
      opciones: ["convenio"],
      fases: ["factibilidad"],
    });
    expect(porSlug.get("anexo-23-estructura-costos-convenio")).toMatchObject({
      categoria: "plantillas",
      opciones: ["convenio"],
    });
    expect(porSlug.get("anexo-30-oxi-facultades-competencias-actores")?.categoria).toBe("normativa");
  });
});
