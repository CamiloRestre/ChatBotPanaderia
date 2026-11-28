const BARRIOS_DATA = `
12 de Octubre|4500
3 Milenio|3500
7 de Agosto|3000
Aeropuerto Farfán|5000
Agua Clara después de la Iglesia|3500
Agua Clara hasta la Iglesia|3000
Agua Viva|3500
Aguaclara|3000
Alameda 1|3000
Alameda 2|3000
Alcaldía Municipal|3000
Altos de la Colina|3500
Alvernia|3000
Arboledas del Darién|3500
Asogrin|4000
Avenida Cali|4000
B. Tomás Uribe|2500
Balcones del Empedrado|3500
Balcones del Lago|3500
Bancos|3000
Batallón Antinarcóticos|5000
Batallón de Alta Montaña|5000
Bello Horizonte|3500
Bicentenario Plaza|3000
Bloques de San Luis|3000
Bloques del Retiro|3500
Bolívar|3500
Bosquecito|3000
Bosques de Alcalá|4000
Bosques de Maracaibo|3500
Brisas de San Antonio|1500
Buenos Aires|4000
Caballerizas de San Benito|4000
Caficentro|3500
Callejón El Diamante|3000
Campiña|3000
Casa Huertas|1500
Casona|1500
Ceiba|3500
Centro Comercial del Parque|3000
Centro Comercial La Herradura|3500
Cespedes|3000
Chiminangos|3500
Ciudad Campestre|4500
Clínica Alvernia|3000
Clínica Bonsana|3000
Clínica Dolormed|3000
Clínica María Ángel|3000
Clínica San Francisco|3000
Club Colonial|3000
Coliseo de Ferias|2500
Colombina|5000
Comfandi Centro Turístico|5000
Comuneros|3500
Cóndor 1|3000
Cóndor 2|3000
Confenalco La Rivera|5000
Conjucto Residencial Lucitania|4000
Conjunto Residencial Lusitania|4000
Cruz Roja|3000
Delicias|3500
Departamental|3500
Descanso|3500
Diablo Rojo|3500
Dian|3000
Edificio Vita|3000
El Bosque|1500
El Centro|3000
El Dorado|2500
El Jardín|3000
El Lago|4000
El Manal|2500
El Palmar|3000
El Paraíso|3000
El Príncipe|4000
El Progresar|3500
El Refugio|3500
El Retiro|3500
El Samán|3500
Entre Ríos|3000
Escobar|3000
Escuela Simón Bolívar|5000
Estambul|3500
Farfán|4000
Fátima|4000
Flor de la Campana|3500
Franciscanos|3000
Galería Pabellón|3000
Guayacanes|4000
Hacienda La Colina|5000
Herradura|3500
Holanda|2000
Homecenter|3500
Hospital Rubén Cruz Vélez|3500
Hospital Tomás Uribe|3000
Hotel Aventura|3500
Hotel Corazon del Valle|3000
Independencia|3000
Inmaculada|1500
Internacional|3500
Jazmín|3500
Jorge Eliécer Gaitán|3500
José Antonio Galán|3500
Juan XXIII|3500
La Alameda|3000
La Bastilla|3500
La Colina|3500
La Cruz|4000
La Esperanza|3000
La Galería|3000
La Graciela|3000
La Merced|3500
La Paz|2500
La Quinta|3500
La Reina|2000
La Rivera|5000
La Santa Cruz|3500
La Selva|3500
La Trinidad|2500
La Villa|2500
Laguito|3500
Las Acacias|4000
Las Américas|3500
Las Brisas|1500
Las Nieves|4000
Las Olas|3000
Las Vegas|1500
Laureles 1|3500
Laureles 2|3500
Levapan|4000
Limonar|3500
Llanito|5000
Loma 1|4500
Loma 2|4500
Lomitas|4000
Maracaibo|3000
Marandúa|3500
María Clara|3500
Miraflores|3500
Morales|2500
Moralito|1500
Municipal|3000
Nariño|5000
Nueva Fátima|4000
Nueva Holanda|2000
Nuevo Aguaclara|3500
Nuevo Alvernia|3000
Nuevo Farfán|4000
Nuevo Morales|3000
Nuevo Príncipe|4000
Nutrium|4000
Olmos|3500
Orence|4000
Palmas de Profresar|4500
Palo Bonito|3000
Panamericano|3500
Parque de Versalles|4500
Parque Industrial|4500
Peñaranda|1500
Pinar|3500
Pinos|3500
Playas|3500
Popular|2000
Portales de Guayacanes|3500
Portales de Riopaila|3000
Portales de San Felipe|3500
Portales del Río|3000
Porvenir|3000
Prados del Norte|3500
Primero De Mayo|4000
Principito|3500
Pueblo Nuevo|3500
Quinta de San Felipe|3500
Rojas|3000
Ruben Cruz|3000
Sajonia|3500
Salesiano|3500
Saman Del Norte|3000
San Antonio|1500
San Benito|3500
Sintra San Carlo|3500
San Carlos|3500
San Gabriel|4000
San Luis|3500
San Marino|3500
San Pedro Claver|3500
San Vicente De Paul|3500
Santa Ines|4000
Santa Isabel|3500
Santa Rita|1500
Sena|5000
Senderos de Villa Liliana|3500
Servicanes|3000
Sintra San Carlos|3500
Terminal Nueva|3500
Tolues|3500
Transversal|3000
Uceva|4000
Urbanizacion Belen|3000
Veranera|3500
Victoria|3500
Villa argelia|5000
Villa Campestre|4000
Villa Colombia|3000
Villa de las palmas|5000
Villa del Lago|4000
Villa Del Rio|4000
Villa del Sur|3000
Villa Liliana|4000
Villa Margarita|4000
Villa Nueva|2000
`.trim();

export const barriosDomicilio = BARRIOS_DATA.split("\n").map((line) => {
  const [nombre, precio] = line.split("|");
  return { nombre, precio: Number(precio) };
});

const GENERIC_ALIASES = new Set([
  "barrio", "barrios", "zona", "zonas", "sector", "sectores", "iglesia",
  "norte", "sur", "rio", "lago", "nuevo", "nueva", "1", "2"
]);
const CONTEXT_WORDS = new Set([
  "a", "al", "barrio", "barrios", "de", "del", "el", "en", "es", "la", "las",
  "los", "mi", "para", "por", "queda", "quiero", "voy", "domicilio", "pedido",
  "enviar", "entregar", "llevar", "hasta", "hacia", "porfa", "porfavor", "calle",
  "carrera", "diagonal", "transversal", "avenida", "un", "una", "me", "refiero",
  "donde", "estoy", "vivo", "miro", "escribe", "indico", "encuentro"
]);
const CUSTOM_ALIASES = new Map([
  ["Agua Clara después de la Iglesia", ["agua clara iglesia", "clara iglesia", "agua clara iglesias"]],
  ["Agua Clara hasta la Iglesia", ["agua clara iglesia", "clara iglesia", "agua clara iglesias"]]
]);

function normalizeBarrio(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function getAliases(nombre) {
  const normalized = normalizeBarrio(nombre);
  const words = normalized.split(" ");
  const aliases = new Set([normalized, normalized.replace(/\s/g, "")]);

  const meaningfulWords = words.filter((word) =>
    !["de", "del", "el", "la", "las", "los"].includes(word)
  );

  for (let start = 0; start < meaningfulWords.length; start += 1) {
    for (let end = start + 1; end <= meaningfulWords.length; end += 1) {
      const phrase = meaningfulWords.slice(start, end).join(" ");
      aliases.add(phrase);
      aliases.add(phrase.replace(/\s/g, ""));
    }
  }

  for (const alias of CUSTOM_ALIASES.get(nombre) || []) aliases.add(normalizeBarrio(alias));

  for (const word of words) {
    if (word.length >= 4 && !GENERIC_ALIASES.has(word)) aliases.add(word);
  }

  for (const alias of [...aliases]) {
    const aliasWords = alias.split(" ");
    const lastWord = aliasWords[aliasWords.length - 1];
    if (lastWord.length < 4) continue;

    for (const singular of [
      lastWord.endsWith("es") ? lastWord.slice(0, -2) : "",
      lastWord.endsWith("s") ? lastWord.slice(0, -1) : ""
    ]) {
      if (singular.length >= 4) {
        aliases.add([...aliasWords.slice(0, -1), singular].join(" "));
      }
    }

    aliases.add([...aliasWords.slice(0, -1), `${lastWord}s`].join(" "));
    aliases.add([...aliasWords.slice(0, -1), `${lastWord}es`].join(" "));
  }

  if (words.length > 1 && ["el", "la", "las", "los"].includes(words[0])) {
    aliases.add(words.slice(1).join(" "));
  }

  return [...aliases].filter((alias) =>
    alias.length >= 2 &&
    !/^\d+$/.test(alias) &&
    !GENERIC_ALIASES.has(alias) &&
    !GENERIC_ALIASES.has(alias.replace(/\s/g, ""))
  );
}

function levenshtein(a, b) {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = previous[j];
      previous[j] = a[i - 1] === b[j - 1]
        ? diagonal
        : Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + 1);
      diagonal = above;
    }
  }
  return previous[b.length];
}

function hasPhrase(text, phrase) {
  return ` ${text} `.includes(` ${phrase} `);
}

function isGenericAlias(input) {
  if (GENERIC_ALIASES.has(input)) return true;
  if (input.includes(" ")) return false;

  const singularForms = [
    input.endsWith("es") ? input.slice(0, -2) : "",
    input.endsWith("s") ? input.slice(0, -1) : ""
  ];
  return singularForms.some((word) => GENERIC_ALIASES.has(word));
}

function exactFullNameMatch(text) {
  const matches = [];

  for (const barrio of barriosDomicilio) {
    const name = normalizeBarrio(barrio.nombre);
    if (!hasPhrase(text, name)) continue;

    const remaining = ` ${text} `.replace(` ${name} `, " ").trim();
    if (!remaining || remaining.split(" ").every((word) =>
      CONTEXT_WORDS.has(word) || /^\d+$/.test(word)
    )) {
      matches.push({ ...barrio, name, length: name.length });
    }
  }

  if (matches.length === 0) return null;
  matches.sort((a, b) => b.length - a.length);
  const longest = matches.filter((match) => match.length === matches[0].length);
  return longest.length === 1 ? longest[0] : null;
}

function approximateFullNameMatch(text) {
  const phrase = text
    .split(" ")
    .filter((word) => !CONTEXT_WORDS.has(word))
    .join(" ");
  if (phrase.length < 4) return null;

  const matches = [];
  for (const barrio of barriosDomicilio) {
    const name = normalizeBarrio(barrio.nombre);
    const distance = levenshtein(phrase, name);
    const maxErrors = name.length >= 9 ? 2 : 1;
    const score = 1 - distance / Math.max(phrase.length, name.length);
    if (distance <= maxErrors && score >= 0.82) {
      matches.push({ ...barrio, name, score });
    }
  }

  if (matches.length === 0) return null;
  matches.sort((a, b) => b.score - a.score || b.name.length - a.name.length);
  const best = matches.filter((match) =>
    match.score === matches[0].score && match.name.length === matches[0].name.length
  );
  return best.length === 1 ? best[0] : null;
}

function candidatesForPhrase(text, fuzzy = false) {
  const matches = new Map();
  const inputWords = text.split(" ");

  for (const barrio of barriosDomicilio) {
    const aliases = getAliases(barrio.nombre);
    let bestScore = 0;
    let bestLength = 0;

    for (const alias of aliases) {
      if (hasPhrase(text, alias)) {
        const score = 1;
        if (alias.length > bestLength) {
          bestScore = score;
          bestLength = alias.length;
        }
        continue;
      }

      if (!fuzzy) continue;

      const aliasWords = alias.split(" ");
      const maxErrors = alias.length >= 9 ? 2 : 1;

      if (aliasWords.length === 1) {
        for (const word of inputWords) {
          if (word.length < 4) continue;
          const distance = levenshtein(word, alias);
          const score = 1 - distance / Math.max(word.length, alias.length);
          if (distance <= maxErrors && score >= 0.78 && score > bestScore) {
            bestScore = score;
            bestLength = alias.length;
          }
        }
      } else {
        for (let start = 0; start <= inputWords.length - aliasWords.length; start += 1) {
          const phrase = inputWords.slice(start, start + aliasWords.length).join(" ");
          const distance = levenshtein(phrase, alias);
          const score = 1 - distance / Math.max(phrase.length, alias.length);
          if (distance <= maxErrors && score >= 0.82 && score > bestScore) {
            bestScore = score;
            bestLength = alias.length;
          }
        }
      }
    }

    if (bestScore > 0) {
      const existing = matches.get(barrio.nombre);
      if (!existing || bestScore > existing.score || bestLength > existing.length) {
        matches.set(barrio.nombre, { ...barrio, score: bestScore, length: bestLength });
      }
    }
  }

  return [...matches.values()];
}

export function resolveBarrio(input, context = "") {
  const normalizedInput = normalizeBarrio(input);
  if (!normalizedInput) return { status: "not_found", candidates: [] };
  if (isGenericAlias(normalizedInput)) {
    const normalizedContext = normalizeBarrio(context);
    const contextMatch = normalizedContext
      ? exactFullNameMatch(normalizedContext)
      : null;
    if (contextMatch && hasPhrase(contextMatch.name, normalizedInput)) {
      return { status: "matched", barrio: contextMatch, fromContext: true };
    }
    return { status: "not_found", candidates: [] };
  }

  const fullName = exactFullNameMatch(normalizedInput);
  if (fullName) return { status: "matched", barrio: fullName };

  let matches = candidatesForPhrase(normalizedInput);
  if (matches.length === 0) {
    const fuzzyFullName = approximateFullNameMatch(normalizedInput);
    if (fuzzyFullName) {
      return { status: "matched", barrio: fuzzyFullName };
    }
    matches = candidatesForPhrase(normalizedInput, true);
  }

  if (matches.length === 0 && context) {
    const normalizedContext = normalizeBarrio(context);
    const contextMatch = exactFullNameMatch(normalizedContext);
    if (contextMatch) return { status: "matched", barrio: contextMatch, fromContext: true };
    matches = candidatesForPhrase(normalizedContext);
  }

  if (matches.length === 0) return { status: "not_found", candidates: [] };

  const highestScore = Math.max(...matches.map((match) => match.score));
  const highestLength = Math.max(...matches
    .filter((match) => match.score === highestScore)
    .map((match) => match.length));
  const best = matches.filter((match) =>
    match.score === highestScore && match.length === highestLength
  );

  if (best.length === 1 && best[0].score >= 0.82) {
    return { status: "matched", barrio: best[0] };
  }

  if (context) {
    const normalizedContext = normalizeBarrio(context);
    const contextMatch = exactFullNameMatch(normalizedContext);
    if (contextMatch && best.some((candidate) => candidate.nombre === contextMatch.nombre)) {
      return { status: "matched", barrio: contextMatch, fromContext: true };
    }
  }

  return {
    status: "ambiguous",
    candidates: best.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
  };
}

export function getZonaByBarrio(barrio) {
  const result = resolveBarrio(barrio);
  if (result.status !== "matched") return null;
  return {
    zona: `zona${Math.ceil(result.barrio.precio / 1000)}`,
    precio: result.barrio.precio,
    barrio: result.barrio.nombre
  };
}

export function getZonaByDistancia(distanciaMetros) {
  if (distanciaMetros <= 800) return { zona: "zona1", precio: 1500 };
  if (distanciaMetros <= 1500) return { zona: "zona2", precio: 2000 };
  if (distanciaMetros <= 2000) return { zona: "zona3", precio: 3000 };
  if (distanciaMetros <= 3000) return { zona: "zona4", precio: 4000 };
  if (distanciaMetros <= 4000) return { zona: "zona5", precio: 5000 };
  return null;
}
