// Motor de sprites Pixel-Art 16x16 estilo Tamagotchi para PokoFocus
// Renderiza sobre un lienzo virtual 24x24 escalado con pixeles nitidos

(function attachSprites(global) {
  const PALETTES = {
    cat: {
      K: '#1f172a', // contorno oscuro
      o: '#ff9f43', // pelaje naranja principal
      O: '#e57c23', // sombreado / rayitas
      C: '#fff2d8', // barriguita crema
      P: '#ff7597', // orejas / nariz / mejillas
      W: '#ffffff', // brillo ojos
      B: '#ff4757', // bandana enfoque
      Y: '#ffd32a', // estrella / detalle dorado
      A: '#ff3838', // alerta rojo
      M: '#7bed9f'  // brillo enfoque
    },
    fox: {
      K: '#1f172a',
      o: '#ff6b4a', // zorrito coral-naranja
      O: '#d9482b', // sombra zorro
      C: '#fff7ea', // mejillas y pecho blanco
      P: '#ff9ff3', // toque rosado
      W: '#ffffff',
      B: '#2ed573', // bandana menta
      Y: '#ffd32a',
      A: '#ff3838',
      M: '#70a1ff'
    },
    ghost: {
      K: '#1f172a',
      o: '#c8b6ff', // cuerpo lavanda
      O: '#9d85f2', // sombreado lavanda
      C: '#f4f0ff', // brillo suave
      P: '#ff8fab', // mejillas kawaii
      W: '#ffffff',
      B: '#ff9f43', // bandana dorada
      Y: '#ffd32a',
      A: '#ff3838',
      M: '#7bed9f'
    }
  };

  // Sprites base 16x16 por tipo de mascota
  const BASES = {
    cat: {
      frameA: [
        '................',
        '..KK........KK..',
        '.KooK......KooK.',
        '.KoPKK....KKPoK.',
        '.KooOOKKKKOOooK.',
        '.KooooooooooooK.',
        'KoooOooooooOoooK',
        'KoooWKooooWKoooK',
        'KoooKKooooKKoooK',
        'KoPPoooPPoooPPoK',
        '.KooooCCCCooooK.',
        '.KoooCCCCCCoooKK',
        '..KooCCCCCCooKoK',
        '..KooCCCCCCooKK.',
        '...KKooKKooKK...',
        '.....KK..KK.....'
      ],
      frameB: [
        '................',
        '................',
        '..KK........KK..',
        '.KooK......KooK.',
        '.KoPKKKKKKKKPoK.',
        '.KooOOooooOOooK.',
        'KooooooooooooooK',
        'KoooWKooooWKoooK',
        'KoooKKooooKKoooK',
        'KoPPoooPPoooPPoK',
        '.KooooCCCCooooKK',
        '.KoooCCCCCCooKoK',
        '..KooCCCCCCooKK.',
        '..KooCCCCCCoooK.',
        '...KKooKKooKK...',
        '.....KK..KK.....'
      ]
    },
    fox: {
      frameA: [
        '.KK..........KK.',
        '.KCK........KCK.',
        '.KoCK......KCoK.',
        '.KooKK....KKooK.',
        '.KoooOKKKKOoooK.',
        '.KooooooooooooK.',
        'KooooooooooooooK',
        'KoooWKooooWKoooK',
        'KCoKKKooooKKKoCK',
        'KCCPoookkoooPCCK',
        '.KCCCCooooCCCCK.',
        '.KoooCCCCCCoooKK',
        '..KooCCCCCCooKCK',
        '..KooCCCCCCooKK.',
        '...KKOOKKOOKK...',
        '.....KK..KK.....'
      ].map((r) => r.replace(/k/g, 'K')),
      frameB: [
        '................',
        '.KK..........KK.',
        '.KCK........KCK.',
        '.KoCKK....KKCoK.',
        '.KoooOKKKKOoooK.',
        '.KooooooooooooK.',
        'KooooooooooooooK',
        'KoooWKooooWKoooK',
        'KCoKKKooooKKKoCK',
        'KCCPooPKKPooPCCK',
        '.KCCCCooooCCCCKK',
        '.KoooCCCCCCooKCK',
        '..KooCCCCCCooKK.',
        '..KooCCCCCCoooK.',
        '...KKOOKKOOKK...',
        '.....KK..KK.....'
      ]
    },
    ghost: {
      frameA: [
        '................',
        '.....KKKKKK.....',
        '...KKCCCCCCKK...',
        '..KCCooooooCCK..',
        '.KCooooooooooCK.',
        '.KooooooooooooK.',
        '.KooooooooooooK.',
        'KoooWKooooWKoooK',
        'KoooKKooooKKoooK',
        'KooPPooooooPPooK',
        'KooooooooooooooK',
        'KoooOooooooOoooK',
        'KooOOOooooOOOooK',
        '.KooKKooooKKooK.',
        '..KK..KKKK..KK..',
        '................'
      ],
      frameB: [
        '................',
        '................',
        '.....KKKKKK.....',
        '...KKCCCCCCKK...',
        '..KCCooooooCCK..',
        '.KCooooooooooCK.',
        '.KooooooooooooK.',
        'KoooWKooooWKoooK',
        'KoooKKooooKKoooK',
        'KooPPooooooPPooK',
        'KooooooooooooooK',
        'KooOOOooooOOOooK',
        '.KooOooooooOooK.',
        '..KKooKKKKooKK..',
        '....KK....KK....',
        '................'
      ]
    }
  };

  function cloneGrid(grid) {
    return grid.map((row) => row.split(''));
  }

  function applyMoodModifications(grid, mood, tick) {
    const g = cloneGrid(grid);

    // Ojos parpadeando en idle o cerrados en descanso
    const isBlink = mood === 'idle' && (tick % 14 === 13);

    if (isBlink || mood === 'break') {
      // Ojos cerrados relajados (linea horizontal)
      g[7][4] = g[7][3];
      g[7][5] = g[7][3];
      g[7][10] = g[7][12];
      g[7][11] = g[7][12];
      g[8][4] = 'K';
      g[8][5] = 'K';
      g[8][10] = 'K';
      g[8][11] = 'K';
    } else if (mood === 'celebrate') {
      // Ojos felices tipo ^ ^
      g[7][4] = 'K';
      g[7][5] = 'K';
      g[7][10] = 'K';
      g[7][11] = 'K';
      g[8][3] = 'K';
      g[8][4] = g[6][4];
      g[8][5] = g[6][5];
      g[8][6] = 'K';
      g[8][9] = 'K';
      g[8][10] = g[6][10];
      g[8][11] = g[6][11];
      g[8][12] = 'K';
    } else if (mood === 'alert') {
      // Cejas fruncidas de "ey, concentremos!"
      g[6][3] = 'K';
      g[6][4] = 'K';
      g[6][5] = 'K';
      g[6][10] = 'K';
      g[6][11] = 'K';
      g[6][12] = 'K';
      // Boquita abierta sorprendida
      g[10][7] = 'K';
      g[10][8] = 'K';
    } else if (mood === 'focus') {
      // Bandana de concentracion en la frente (fila 5)
      for (let x = 2; x <= 13; x++) {
        if (g[5][x] !== '.' && g[5][x] !== 'K') {
          g[5][x] = 'B';
        }
      }
      g[5][7] = 'W';
      g[5][8] = 'W';
    }

    return g.map((r) => r.join(''));
  }

  function drawPixel(ctx, x, y, color, scale) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x * scale), Math.round(y * scale), scale, scale);
  }

  function drawParticles(ctx, mood, tick, scale, palette) {
    const phase = tick % 4;
    if (mood === 'alert') {
      // Signo de exclamacion '!' saltando arriba
      const dy = phase % 2 === 0 ? 0 : 1;
      const ex = 11;
      const ey = 0 + dy;
      // Contorno negro + rojo/amarillo
      const excl = [
        [ex, ey, 'A'], [ex + 1, ey, 'A'],
        [ex, ey + 1, 'A'], [ex + 1, ey + 1, 'Y'],
        [ex, ey + 2, 'A'], [ex + 1, ey + 2, 'A'],
        [ex, ey + 4, 'A'], [ex + 1, ey + 4, 'A']
      ];
      for (const [px, py, code] of excl) {
        drawPixel(ctx, px - 1, py, '#1f172a', scale);
        drawPixel(ctx, px + 1, py, '#1f172a', scale);
      }
      for (const [px, py, code] of excl) {
        drawPixel(ctx, px, py, palette[code], scale);
      }
    } else if (mood === 'focus') {
      // Chispitas de enfoque flotando
      const pts = phase % 2 === 0
        ? [[2, 4, 'Y'], [20, 6, 'M'], [19, 2, 'Y']]
        : [[3, 2, 'M'], [21, 5, 'Y'], [2, 6, 'Y']];
      for (const [px, py, code] of pts) {
        drawPixel(ctx, px, py, palette[code], scale);
      }
    } else if (mood === 'celebrate') {
      // Estrellas y corazones de victoria
      const stars = [
        [3, 3 - (phase % 2), 'Y'],
        [20, 2 + (phase % 2), 'Y'],
        [11, 1 + (phase % 2), 'P'],
        [12, 1 + (phase % 2), 'P'],
        [11, 2 + (phase % 2), 'P'],
        [2, 10 - (phase % 2), 'M'],
        [21, 9 + (phase % 2), 'P']
      ];
      for (const [px, py, code] of stars) {
        drawPixel(ctx, px, py, palette[code], scale);
      }
    } else if (mood === 'break') {
      // Letras "z Z" flotando suavemente
      const rise = phase % 3;
      const zx = 18;
      const zy = 4 - rise;
      const zPixels = [
        [zx, zy], [zx + 1, zy], [zx + 2, zy],
        [zx + 1, zy + 1],
        [zx, zy + 2], [zx + 1, zy + 2], [zx + 2, zy + 2]
      ];
      for (const [px, py] of zPixels) {
        drawPixel(ctx, px, py, '#d8e2ff', scale);
      }
    }
  }

  function renderPet(canvas, { petType = 'cat', mood = 'idle', tick = 0 }) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const virtualSize = 24;
    const scale = Math.floor(canvas.width / virtualSize);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const palette = PALETTES[petType] || PALETTES.cat;
    const baseSet = BASES[petType] || BASES.cat;
    const useFrameB = tick % 2 === 1;
    const rawGrid = useFrameB ? baseSet.frameB : baseSet.frameA;
    const grid = applyMoodModifications(rawGrid, mood, tick);

    // Sombra ovalada pixelada en el suelo
    const shadowY = 21;
    ctx.fillStyle = 'rgba(18, 14, 30, 0.36)';
    for (let sx = 6; sx <= 17; sx++) {
      ctx.fillRect(sx * scale, shadowY * scale, scale, scale);
    }
    ctx.fillStyle = 'rgba(18, 14, 30, 0.22)';
    for (let sx = 7; sx <= 16; sx++) {
      ctx.fillRect(sx * scale, (shadowY + 1) * scale, scale, scale);
    }

    // Desplazamiento vertical / temblor segun el estado de animo
    let offsetX = 4;
    let offsetY = 5;

    if (mood === 'celebrate') {
      offsetY = tick % 2 === 0 ? 3 : 5;
    } else if (mood === 'alert') {
      offsetX = tick % 2 === 0 ? 3 : 5;
      offsetY = 5;
    } else if (mood === 'focus') {
      offsetY = tick % 2 === 0 ? 5 : 4;
    } else if (petType === 'ghost') {
      offsetY = tick % 2 === 0 ? 4 : 5;
    }

    // Dibujar sprite 16x16
    for (let y = 0; y < 16; y++) {
      const row = grid[y];
      for (let x = 0; x < 16; x++) {
        const ch = row[x];
        if (ch === '.' || !palette[ch]) continue;
        drawPixel(ctx, offsetX + x, offsetY + y, palette[ch], scale);
      }
    }

    // Dibujar particulas / iconos de estado
    drawParticles(ctx, mood, tick, scale, palette);
  }

  global.PokoSprites = {
    renderPet
  };
})(window);
