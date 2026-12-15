/** El remolino de Aliados Oxi con un reflejo fijo sobre el logo en movimiento. */
export function OrbeHugo({
  className = "",
  etiqueta,
  animado = true,
}: {
  className?: string;
  etiqueta?: string;
  animado?: boolean;
}) {
  return (
    <span
      {...(etiqueta ? { role: "img", "aria-label": etiqueta } : { "aria-hidden": true })}
      className={`orbe-hugo relative isolate block shrink-0 overflow-hidden rounded-full ${className}`.trim()}
    >
      {/* El logo se pinta aunque aún no hayan cargado los estilos de la animación. */}
      <span
        className={animado ? "remolino-hugo" : undefined}
        style={{
          display: "block",
          width: "100%",
          height: "100%",
          background: 'url("/logo.png") center / 117% 105% no-repeat, linear-gradient(135deg, #ffad68, #cd385a, #409ee5)',
        }}
      />
    </span>
  );
}
