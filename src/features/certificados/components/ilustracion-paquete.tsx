/** La carpeta con los certificados de la tarjeta de estado. La insignia repite con color y trazo lo que ya dice el texto. */
export function IlustracionPaquete({ tono, className }: { tono: "alerta" | "listo" | "curso"; className?: string }) {
  const insignia = {
    alerta: { color: "#ffb344", trazo: "M208 126v12m0 9v.3" },
    listo: { color: "#1bbb8d", trazo: "m198 137 7 7 13-15" },
    curso: { color: "#426cf7", trazo: "M208 126v12l8 4" },
  }[tono];
  return (
    <svg viewBox="0 0 274 211" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="paquete-hoja" x2=".9" y2="1"><stop stopColor="#fff" /><stop offset="1" stopColor="#e9efff" /></linearGradient>
        <linearGradient id="paquete-carpeta" x1=".1" x2=".84" y2="1"><stop stopColor="#92cfff" /><stop offset=".52" stopColor="#528bff" /><stop offset="1" stopColor="#3254d4" /></linearGradient>
        <linearGradient id="paquete-brillo" x2="1" y2="1"><stop stopColor="#fff" stopOpacity=".85" /><stop offset="1" stopColor="#b8deff" stopOpacity=".32" /></linearGradient>
        <filter id="paquete-sombra" x="-50%" y="-50%" width="200%" height="220%"><feDropShadow dx="1" dy="9" stdDeviation="9" floodColor="#273d8e" floodOpacity=".22" /></filter>
      </defs>
      <g stroke="#829dec" strokeOpacity=".52">
        <ellipse cx="138" cy="114" rx="127" ry="57" transform="rotate(-21 138 114)" strokeDasharray="3 6" />
        <ellipse cx="138" cy="115" rx="108" ry="49" transform="rotate(-21 138 115)" strokeOpacity=".26" />
      </g>
      <g transform="rotate(-7 136 104)" filter="url(#paquete-sombra)">
        <path fill="#456ade" d="M58 77q0-9 10-9h42l13 12h80q9 0 9 10v71q0 10-10 10H69q-11 0-11-10z" />
        <rect x="85" y="35" width="99" height="111" rx="8" fill="#b7ceff" transform="rotate(-9 134 96)" />
        <rect x="99" y="30" width="94" height="127" rx="8" fill="url(#paquete-hoja)" stroke="#fff" strokeWidth="2" transform="rotate(12 145 93)" />
        <rect x="82" y="41" width="104" height="116" rx="9" fill="url(#paquete-hoja)" stroke="#fff" strokeWidth="2" />
        <rect x="96" y="56" width="21" height="22" rx="6" fill="#dbe8ff" />
        <path d="m101 67 4 4 7-8" stroke="#426af6" strokeWidth="2.5" />
        <path d="M126 61h44m-44 10h31M97 88h73m-73 10h47" stroke="#b4c8ef" strokeWidth="4.5" />
        <path fill="url(#paquete-carpeta)" stroke="url(#paquete-brillo)" strokeWidth="2" d="M54 101q-2-9 9-9h43q6 0 10 5l7 8h83q10 0 10 10l-3 47q0 10-12 10H73q-11 0-12-11Z" />
        <path d="M77 146h26m-25 8h40" stroke="#d5eaff" strokeOpacity=".84" strokeWidth="4" />
      </g>
      <g filter="url(#paquete-sombra)">
        <circle cx="208" cy="137" r="25" fill={insignia.color} stroke="#fff" strokeWidth="4" />
        <path d={insignia.trazo} stroke="#fff" strokeWidth="4.5" />
      </g>
      <path d="M45 38v13m-6-6h12m165-21v9m-4-4h8" stroke="#7a90f5" strokeWidth="2.3" />
      <circle cx="40" cy="144" r="3" fill="#ef9886" />
    </svg>
  );
}
