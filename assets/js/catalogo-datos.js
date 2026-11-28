/* GENERADO por scripts/generar-catalogo.js a partir de productos.json.
   NO EDITAR A MANO: `npm run catalogo:generar` lo reescribe y
   `npm run catalogo:check` falla si alguien lo cambia.
   Sólo datos públicos: el stock real lo decide el servidor al pagar. */

export const PRODUCTOS = Object.freeze([
  {
    "sku": "ValEnd",
    "nombre": "Dientes Valquiria para práctica de endodoncia",
    "corto": "Nervio sintético líder en la industria, anatomía interna completa.",
    "precio": 40183,
    "regular": 63900,
    "img": "https://res.cloudinary.com/dyzgyuixk/image/upload/f_auto,q_auto/endo_ahtc7k",
    "claves": [
      "endodoncia",
      "endo",
      "endos",
      "conducto",
      "conductos",
      "nervio",
      "endodoncista",
      "endodontico",
      "endodonzia",
      "practica endodoncia",
      "kit endo",
      "kit endodoncia",
      "permanentes",
      "instrumentacion",
      "obturacion"
    ]
  },
  {
    "sku": "ValPulpo",
    "nombre": "Dientes Valquiria para práctica de pulpotomía",
    "corto": "Dientes infantiles con cámara y raíces simuladas, tamaño realista.",
    "precio": 44401,
    "regular": 53900,
    "img": "https://res.cloudinary.com/dyzgyuixk/image/upload/f_auto,q_auto/pulpo_frybuu",
    "claves": [
      "pulpotomia",
      "pulpo",
      "pulpos",
      "pediatria",
      "pediatrico",
      "infantil",
      "niño",
      "niños",
      "odontopediatria",
      "kit pulpo",
      "kit pulpotomia",
      "deciduo",
      "temporales",
      "dientes de leche",
      "pulpar"
    ]
  },
  {
    "sku": "DientesRealistas",
    "nombre": "Kit de 32 dientes realistas",
    "corto": "Arcada completa de adulto con nervio simulado y estuche protector.",
    "precio": 100711,
    "regular": 129900,
    "img": "https://res.cloudinary.com/dyzgyuixk/image/upload/f_auto,q_auto/realistas_dxfhrr",
    "claves": [
      "realista",
      "realistas",
      "kit realista",
      "kit completo",
      "completo",
      "32 dientes",
      "boca completa",
      "arcada",
      "incisivos",
      "caninos",
      "premolares",
      "molares",
      "ultra realista",
      "ultrarealista",
      "set completo",
      "kit avanzado",
      "estuche",
      "dentadura",
      "juego completo"
    ]
  },
  {
    "sku": "Endotnissin",
    "nombre": "Dientes tipo Nissin para endodoncia",
    "corto": "Compatibles con tipodonto Nissin, con el nervio sintético Valquiria.",
    "precio": 71958,
    "regular": 99000,
    "img": "https://res.cloudinary.com/dyzgyuixk/image/upload/f_auto,q_auto/endonissin_b0hlmi",
    "claves": [
      "nissin",
      "nisin",
      "nisiin",
      "nicin",
      "nissim",
      "nissan",
      "nissn",
      "tipodonto",
      "typodont",
      "tipo nissin",
      "compatible nissin",
      "kit nissin",
      "simulador",
      "fantoma",
      "maniqui"
    ]
  }
].map(Object.freeze));

/* Tope de protección por línea: el mismo que aplica quote-engine.js. No es
   inventario; el servidor sigue siendo la autoridad final. */
export const TOPE_POR_LINEA = 200;
/* Valores POR DEFECTO del código (quote-engine.js). La configuración
   efectiva de Render puede sobrescribirlos: ver docs/WEB_2_0_FASE_1.md. */
export const ENVIO_GRATIS_DESDE = 100000;
export const COSTO_ENVIO = 15000;
export const IVA_INCLUIDO = true;
export const IVA_TASA_PORCENTAJE = 16;
