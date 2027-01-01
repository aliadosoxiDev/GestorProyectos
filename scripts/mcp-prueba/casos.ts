import type { Caso } from "./caso";
import { acueducto } from "./casos/acueducto";
import { mobiliario } from "./casos/mobiliario";
import { placaHuella } from "./casos/placa-huella";
import { salud } from "./casos/salud";

export const CASOS: Record<string, Caso> = { mobiliario, acueducto, salud, "placa-huella": placaHuella };
