// Little canvases: team logos, jerseys, faces, floors, boards, crowds. Everything is painted at low
// resolution on purpose and shown with nearest-neighbour filtering.
(function (root) {
  'use strict';
  const { sin, cos, PI, floor, abs, min, max } = Math;
  const cv = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  function hex(c) {
    const n = parseInt(c.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  const rgb = (a) =>
    '#' +
    a
      .map((v) =>
        max(0, min(255, Math.round(v)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  const shade = (c, k) => rgb(hex(c).map((v) => (k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  const lum = (c) => {
    const [r, g, b] = hex(c);
    return (r * 0.3 + g * 0.59 + b * 0.11) / 255;
  };
  const readable = (bg, a, b) =>
    abs(lum(bg) - lum(a)) > 0.3 ? a : abs(lum(bg) - lum(b)) > 0.3 ? b : lum(bg) > 0.5 ? '#15161a' : '#ffffff';

  const poly = (g, pts, f) => {
    g.fillStyle = f;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
    g.fill();
  };
  const circ = (g, x, y, r, f) => {
    g.fillStyle = f;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  const rect = (g, x, y, w, h, f) => {
    g.fillStyle = f;
    g.fillRect(x, y, w, h);
  };
  const star = (g, x, y, r, f, n = 5, k = 0.42, rot = -PI / 2) => {
    const p = [];
    for (let i = 0; i < n * 2; i++) {
      const a = rot + (i * PI) / n,
        q = i % 2 ? r * k : r;
      p.push([x + cos(a) * q, y + sin(a) * q]);
    }
    poly(g, p, f);
  };
  const line = (g, pts, f, w) => {
    g.strokeStyle = f;
    g.lineWidth = w;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.stroke();
  };

  // Each logo draws in a 32x32 box: a = main ink, b = second ink, k = outline
  const LOGO = {
    devil: (g, a, b, k) => {
      if (crest) g.drawImage(crest, 0, 0, 32, 32);
      else circ(g, 16, 16, 14, '#e02424');
    },
    lock: (g, a, b, k) => {
      g.strokeStyle = b;
      g.lineWidth = 4;
      g.beginPath();
      g.arc(16, 13, 7, PI, 0);
      g.stroke();
      rect(g, 6, 13, 20, 16, k);
      circ(g, 16, 20, 2.6, b);
      rect(g, 15, 20, 2, 5, b);
    },
    sinring: (g, a, b, k) => {
      circ(g, 16, 17, 13.5, '#e01b1b');
      circ(g, 16, 17, 9.5, '#141114');
      poly(
        g,
        [
          [8, 1],
          [12, 6],
          [16, 0],
          [20, 6],
          [24, 1],
          [23, 9],
          [9, 9],
        ],
        '#e01b1b',
      );
      [
        [2, 10],
        [30, 10],
        [1, 20],
        [31, 20],
        [7, 30],
        [25, 30],
      ].forEach((p) =>
        poly(
          g,
          [
            [16, 17],
            [p[0], p[1] - 3],
            [p[0], p[1] + 3],
          ],
          '#e01b1b',
        ),
      );
      circ(g, 16, 17, 9.5, '#141114');
      g.fillStyle = '#e01b1b';
      g.font = '900 15px "Arial Black", sans-serif';
      g.textAlign = 'center';
      g.fillText('7', 16, 23);
    },
    tassie: (g, a, b, k) => {
      poly(
        g,
        [
          [3, 3],
          [10, 8],
          [22, 8],
          [29, 3],
          [29, 15],
          [26, 23],
          [19, 31],
          [13, 31],
          [6, 23],
          [3, 15],
        ],
        '#8fe39a',
      );
      poly(
        g,
        [
          [5, 6],
          [10, 10],
          [22, 10],
          [27, 6],
          [27, 15],
          [24, 22],
          [18, 29],
          [14, 29],
          [8, 22],
          [5, 15],
        ],
        '#0f8a4a',
      );
      poly(
        g,
        [
          [8, 14],
          [14, 17],
          [9, 18],
        ],
        '#ffe27a',
      );
      poly(
        g,
        [
          [24, 14],
          [18, 17],
          [23, 18],
        ],
        '#ffe27a',
      );
      poly(
        g,
        [
          [9, 21],
          [23, 21],
          [18, 28],
          [14, 28],
        ],
        '#0c1f16',
      );
      [10.5, 14, 17, 20.5].forEach((x) =>
        poly(
          g,
          [
            [x - 1, 21],
            [x + 1.6, 21],
            [x + 0.3, 24.5],
          ],
          '#fff',
        ),
      );
      circ(g, 16, 18.5, 1.8, '#0c1f16');
    },
    warrior: (g, a, b, k) => {
      rect(g, 2, 2, 28, 28, '#0c0c10');
      poly(
        g,
        [
          [4, 18],
          [7, 8],
          [15, 4],
          [15, 12],
          [10, 15],
          [15, 18],
          [13, 27],
          [8, 24],
        ],
        '#f06aa8',
      );
      poly(
        g,
        [
          [28, 18],
          [25, 8],
          [17, 4],
          [17, 12],
          [22, 15],
          [17, 18],
          [19, 27],
          [24, 24],
        ],
        '#36a9e1',
      );
      poly(
        g,
        [
          [8, 15],
          [14, 17],
          [9, 18],
        ],
        '#0c0c10',
      );
      poly(
        g,
        [
          [24, 15],
          [18, 17],
          [23, 18],
        ],
        '#0c0c10',
      );
      line(
        g,
        [
          [27, 3],
          [21, 12],
        ],
        '#ffffff',
        1.6,
      );
    },
    bridge: (g, a, b, k) => {
      circ(g, 16, 16, 14.5, k);
      circ(g, 16, 16, 13, b);
      poly(
        g,
        [
          [3, 19],
          [10, 12],
          [14, 21],
          [14, 28],
          [6, 25],
        ],
        a,
      );
      poly(
        g,
        [
          [29, 19],
          [22, 12],
          [18, 21],
          [18, 28],
          [26, 25],
        ],
        a,
      );
      g.strokeStyle = k;
      g.lineWidth = 1.8;
      g.beginPath();
      g.arc(16, 3, 13, PI * 0.22, PI * 0.78);
      g.stroke();
      g.beginPath();
      g.arc(16, -1, 14, PI * 0.22, PI * 0.78);
      g.stroke();
    },
    rock: (g, a, b, k) => {
      poly(
        g,
        [
          [4, 24],
          [7, 11],
          [15, 4],
          [25, 8],
          [30, 20],
          [24, 29],
          [10, 29],
        ],
        k,
      );
      poly(
        g,
        [
          [6, 23],
          [9, 12],
          [15, 6],
          [18, 15],
          [12, 27],
        ],
        '#b9bcc2',
      );
      poly(
        g,
        [
          [15, 6],
          [24, 9],
          [28, 20],
          [18, 15],
        ],
        '#8b8d92',
      );
      poly(
        g,
        [
          [18, 15],
          [28, 20],
          [23, 27],
          [12, 27],
        ],
        '#5f6167',
      );
      poly(
        g,
        [
          [12, 16],
          [15, 18],
          [12, 20],
        ],
        '#e8762b',
      );
    },
    cheese: (g, a, b, k) => {
      poly(
        g,
        [
          [2, 17],
          [22, 5],
          [30, 14],
          [30, 27],
          [2, 27],
        ],
        k,
      );
      poly(
        g,
        [
          [4, 17],
          [22, 7],
          [28, 14.5],
        ],
        '#ffe27a',
      );
      rect(g, 4, 17, 24.5, 8.5, '#f4b01f');
      circ(g, 10, 21, 2.4, '#b9791a');
      circ(g, 19, 22, 1.8, '#b9791a');
      circ(g, 24, 19, 1.5, '#b9791a');
    },
    apple: (g, a, b, k) => {
      circ(g, 11.5, 18, 9.5, k);
      circ(g, 20.5, 18, 9.5, k);
      circ(g, 12, 18, 7.8, '#d92a3a');
      circ(g, 20, 18, 7.8, '#d92a3a');
      rect(g, 12, 18, 8, 9, '#d92a3a');
      circ(g, 9.5, 15, 2, '#ff9a8a');
      line(
        g,
        [
          [16, 11],
          [17, 4],
        ],
        '#5a3214',
        2,
      );
      poly(
        g,
        [
          [17, 7],
          [24, 2],
          [25, 7],
        ],
        '#4f8a2b',
      );
    },
    roo: (g, a, b, k) => {
      circ(g, 16, 16, 14.5, k);
      circ(g, 16, 16, 13, '#0d6b3a');
      poly(
        g,
        [
          [7, 26],
          [4, 21],
          [12, 20],
          [15, 12],
          [20, 9],
          [20, 5],
          [22, 8],
          [23, 5],
          [24, 9],
          [27, 12],
          [22, 13],
          [21, 18],
          [24, 19],
          [20, 20],
          [18, 24],
          [22, 27],
          [15, 26],
          [12, 24],
        ],
        '#f7c51e',
      );
    },
    tie: (g, a, b, k) => {
      poly(
        g,
        [
          [12, 3],
          [20, 3],
          [18, 9],
          [22, 24],
          [16, 30],
          [10, 24],
          [14, 9],
        ],
        k,
      );
      poly(
        g,
        [
          [13, 4],
          [19, 4],
          [17, 9],
          [15, 9],
        ],
        b,
      );
      poly(
        g,
        [
          [15, 10],
          [17, 10],
          [20, 24],
          [16, 28],
          [12, 24],
        ],
        a,
      );
      line(
        g,
        [
          [13, 20],
          [18, 15],
        ],
        b,
        2,
      );
      line(
        g,
        [
          [14, 25],
          [19, 20],
        ],
        b,
        2,
      );
    },
    cone: (g, a, b, k) => {
      rect(g, 4, 25, 24, 5, k);
      poly(
        g,
        [
          [16, 1],
          [25, 26],
          [7, 26],
        ],
        k,
      );
      poly(
        g,
        [
          [16, 4],
          [23, 25],
          [9, 25],
        ],
        a,
      );
      poly(
        g,
        [
          [13.6, 12],
          [18.4, 12],
          [19.8, 16],
          [12.2, 16],
        ],
        b,
      );
      poly(
        g,
        [
          [11, 20],
          [21, 20],
          [22, 23],
          [10, 23],
        ],
        b,
      );
      rect(g, 5, 26, 22, 3, a);
    },
    heart: (g, a, b, k) => {
      const h = (s, f) => {
        g.fillStyle = f;
        g.beginPath();
        g.moveTo(16, 16 + 13 * s);
        g.bezierCurveTo(16 - 20 * s, 16, 16 - 13 * s, 16 - 17 * s, 16, 16 - 6 * s);
        g.bezierCurveTo(16 + 13 * s, 16 - 17 * s, 16 + 20 * s, 16, 16, 16 + 13 * s);
        g.fill();
      };
      h(1.05, k);
      h(0.88, a);
      line(
        g,
        [
          [9, 18],
          [23, 11],
        ],
        b,
        2.6,
      );
      line(
        g,
        [
          [23, 11],
          [25, 14],
        ],
        b,
        2.6,
      );
    },
    keg: (g, a, b, k) => {
      g.save();
      g.translate(16, 16);
      g.rotate(0.35);
      rect(g, -9, -13, 18, 26, k);
      rect(g, -8, -12, 16, 24, a);
      rect(g, -9, -7, 18, 3, b);
      rect(g, -9, 4, 18, 3, b);
      rect(g, -5, -12, 3, 24, shade(a, 0.3));
      circ(g, 0, -1, 3, k);
      g.restore();
      circ(g, 27, 24, 2, b);
      circ(g, 28, 29, 1.4, b);
    },
    wheel: (g, a, b, k) => {
      circ(g, 16, 16, 14, k);
      circ(g, 16, 16, 12, b);
      circ(g, 16, 16, 7.5, k);
      circ(g, 16, 16, 6, a);
      for (let i = 0; i < 6; i++) circ(g, 16 + cos((i * PI) / 3) * 4, 16 + sin((i * PI) / 3) * 4, 1.5, k);
      circ(g, 16, 16, 1.6, b);
    },
    couch: (g, a, b, k) => {
      rect(g, 3, 9, 26, 17, k);
      rect(g, 5, 10, 22, 9, a);
      rect(g, 3, 14, 5, 11, b);
      rect(g, 24, 14, 5, 11, b);
      rect(g, 8, 18, 16, 6, shade(a, 0.25));
      rect(g, 15.5, 18, 1, 6, k);
      rect(g, 5, 26, 3, 3, k);
      rect(g, 24, 26, 3, 3, k);
    },
    cookie: (g, a, b, k) => {
      circ(g, 16, 16, 13.5, k);
      circ(g, 16, 16, 12, '#d9a45b');
      [
        [11, 11],
        [19, 10],
        [22, 18],
        [14, 20],
        [9, 18],
        [18, 24],
      ].forEach((p) => circ(g, p[0], p[1], 2, '#5a3214'));
      circ(g, 28, 6, 5.5, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-out';
      circ(g, 28, 7, 6, '#000');
      g.globalCompositeOperation = 'source-over';
    },
    cash: (g, a, b, k) => {
      rect(g, 2, 8, 28, 17, k);
      rect(g, 3, 9, 26, 15, a);
      rect(g, 5, 11, 22, 11, b);
      circ(g, 16, 16.5, 5, a);
      g.fillStyle = b;
      g.font = 'bold 10px sans-serif';
      g.textAlign = 'center';
      g.fillText('$', 16, 20);
    },
    palm: (g, a, b, k) => {
      circ(g, 16, 16, 14.5, k);
      circ(g, 16, 16, 13, b);
      circ(g, 16, 18, 8, '#ffcf5a');
      line(
        g,
        [
          [15, 28],
          [17, 13],
        ],
        k,
        3,
      );
      [
        [6, 12],
        [9, 6],
        [17, 4],
        [25, 8],
        [27, 14],
      ].forEach((p) => line(g, [[17, 12], p], a, 3));
    },
    cityscape: (g, a, b, k) => {
      circ(g, 16, 16, 14.5, k);
      circ(g, 16, 16, 13, b);
      rect(g, 5, 17, 6, 9, a);
      rect(g, 12, 13, 4, 14, a);
      rect(g, 21, 15, 6, 11, a);
      rect(g, 17.5, 4, 2, 24, k);
      rect(g, 16, 9, 5, 3, k);
    },
    bell: (g, a, b, k) => {
      poly(
        g,
        [
          [16, 3],
          [22, 7],
          [24, 20],
          [28, 25],
          [4, 25],
          [8, 20],
          [10, 7],
        ],
        k,
      );
      poly(
        g,
        [
          [16, 5],
          [20, 8],
          [22, 20],
          [25, 23.5],
          [7, 23.5],
          [10, 20],
          [12, 8],
        ],
        a,
      );
      circ(g, 16, 27, 3, k);
      line(
        g,
        [
          [18, 24],
          [16, 18],
          [19, 14],
          [17, 9],
        ],
        k,
        1.5,
      );
    },
    moon: (g, a, b, k) => {
      circ(g, 16, 16, 14, k);
      circ(g, 16, 16, 12.5, a);
      circ(g, 14, 16, 9, '#ffe27a');
      circ(g, 18, 14, 8, a);
      star(g, 23, 21, 3.4, b);
    },
    dice: (g, a, b, k) => {
      g.save();
      g.translate(16, 16);
      g.rotate(-0.25);
      rect(g, -11, -11, 22, 22, k);
      rect(g, -9.5, -9.5, 19, 19, b);
      [
        [-5, -5],
        [5, -5],
        [0, 0],
        [-5, 5],
        [5, 5],
      ].forEach((p) => circ(g, p[0], p[1], 2.1, '#b01030'));
      g.restore();
    },
    flamingo: (g, a, b, k) => {
      circ(g, 16, 16, 14.5, k);
      circ(g, 16, 16, 13, a);
      g.save();
      circ(g, 16, 19, 6, b);
      line(
        g,
        [
          [19, 17],
          [22, 12],
          [18, 9],
          [19, 6],
          [22, 6],
        ],
        b,
        2.6,
      );
      line(
        g,
        [
          [22, 6],
          [24, 8],
        ],
        k,
        2,
      );
      line(
        g,
        [
          [15, 24],
          [15, 29],
        ],
        b,
        1.4,
      );
      line(
        g,
        [
          [18, 24],
          [20, 27],
          [18, 29],
        ],
        b,
        1.4,
      );
      g.restore();
    },
    train: (g, a, b, k) => {
      rect(g, 5, 4, 22, 24, k);
      rect(g, 6, 5, 20, 21, b);
      rect(g, 8, 8, 16, 8, '#bfe6ef');
      rect(g, 15.4, 8, 1.4, 8, k);
      rect(g, 6, 18, 20, 3, a);
      circ(g, 10, 23.5, 1.7, '#fff');
      circ(g, 22, 23.5, 1.7, '#fff');
      rect(g, 7, 28, 4, 3, k);
      rect(g, 21, 28, 4, 3, k);
    },
    cat: (g, a, b, k) => {
      poly(
        g,
        [
          [5, 3],
          [12, 9],
          [20, 9],
          [27, 3],
          [28, 20],
          [21, 29],
          [11, 29],
          [4, 20],
        ],
        k,
      );
      circ(g, 11, 17, 2.6, a);
      circ(g, 21, 17, 2.6, a);
      rect(g, 10.5, 15, 1.2, 4, k);
      rect(g, 20.5, 15, 1.2, 4, k);
      poly(
        g,
        [
          [14, 21],
          [18, 21],
          [16, 23.5],
        ],
        '#ff8a8a',
      );
      line(
        g,
        [
          [2, 20],
          [9, 22],
        ],
        '#fff',
        1,
      );
      line(
        g,
        [
          [30, 20],
          [23, 22],
        ],
        '#fff',
        1,
      );
    },
    maple: (g, a, b, k) => {
      const L = [
        [16, 2],
        [18.5, 8],
        [22, 6],
        [21, 13],
        [25, 10],
        [26, 13],
        [30, 13],
        [27, 18],
        [28, 20],
        [21, 23],
        [21, 25],
        [17, 24.5],
        [17, 30],
        [15, 30],
        [15, 24.5],
        [11, 25],
        [11, 23],
        [4, 20],
        [5, 18],
        [2, 13],
        [6, 13],
        [7, 10],
        [11, 13],
        [10, 6],
        [13.5, 8],
      ];
      g.lineWidth = 2;
      g.strokeStyle = b;
      g.beginPath();
      L.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
      g.closePath();
      g.stroke();
      poly(g, L, a);
    },
    star: (g, a, b, k) => {
      star(g, 16, 17, 15.5, k);
      star(g, 16, 17, 12.5, b);
      star(g, 16, 17, 6.5, a);
    },
    lion: (g, a, b, k) => {
      for (let i = 0; i < 12; i++)
        circ(g, 16 + cos((i * PI) / 6) * 10, 16 + sin((i * PI) / 6) * 10, 4.4, i % 2 ? '#d99a2b' : '#b87318');
      circ(g, 16, 16, 9, '#f2c063');
      circ(g, 12.5, 14, 1.6, k);
      circ(g, 19.5, 14, 1.6, k);
      poly(
        g,
        [
          [13, 18],
          [19, 18],
          [16, 21],
        ],
        k,
      );
      line(
        g,
        [
          [16, 21],
          [16, 23.5],
        ],
        k,
        1.4,
      );
    },
    wolf: (g, a, b, k) => {
      poly(
        g,
        [
          [4, 2],
          [11, 9],
          [21, 9],
          [28, 2],
          [28, 16],
          [20, 25],
          [16, 31],
          [12, 25],
          [4, 16],
        ],
        k,
      );
      poly(
        g,
        [
          [6, 6],
          [11, 11],
          [21, 11],
          [26, 6],
          [26, 15],
          [16, 28],
          [6, 15],
        ],
        b,
      );
      poly(
        g,
        [
          [8, 14],
          [14, 17],
          [9, 18],
        ],
        a,
      );
      poly(
        g,
        [
          [24, 14],
          [18, 17],
          [23, 18],
        ],
        a,
      );
      poly(
        g,
        [
          [14, 24],
          [18, 24],
          [16, 27.5],
        ],
        k,
      );
    },
    rooster: (g, a, b, k) => {
      circ(g, 16, 16, 14.5, k);
      circ(g, 16, 16, 13, b);
      poly(
        g,
        [
          [8, 26],
          [9, 15],
          [15, 9],
          [21, 11],
          [20, 20],
          [15, 27],
        ],
        a,
      );
      [
        [13, 7],
        [17, 5.5],
        [20, 7.5],
      ].forEach((p) => circ(g, p[0], p[1], 2.6, '#d92a3a'));
      poly(
        g,
        [
          [21, 11],
          [26, 13],
          [21, 15],
        ],
        '#f2b632',
      );
      circ(g, 18, 12, 1.3, '#fff');
      circ(g, 20, 18, 2.2, '#d92a3a');
    },
    cross: (g, a, b, k) => {
      rect(g, 3, 3, 26, 26, '#ffffff');
      rect(g, 5, 5, 22, 22, '#d9252a');
      rect(g, 13, 8, 6, 16, '#fff');
      rect(g, 8, 13, 16, 6, '#fff');
    },
    bull: (g, a, b, k) => {
      line(
        g,
        [
          [4, 5],
          [6, 12],
          [12, 13],
        ],
        b,
        3.4,
      );
      line(
        g,
        [
          [28, 5],
          [26, 12],
          [20, 13],
        ],
        b,
        3.4,
      );
      poly(
        g,
        [
          [9, 11],
          [23, 11],
          [22, 21],
          [19, 29],
          [13, 29],
          [10, 21],
        ],
        k,
      );
      circ(g, 12.6, 17, 1.6, '#ff5a3c');
      circ(g, 19.4, 17, 1.6, '#ff5a3c');
      g.strokeStyle = b;
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(16, 27, 2.6, 0, PI);
      g.stroke();
    },
    sun: (g, a, b, k) => {
      star(g, 16, 16, 15.5, '#c98a12', 12, 0.62);
      star(g, 16, 16, 13.5, '#f3b81f', 12, 0.62);
      circ(g, 16, 16, 7, '#ffd95a');
      circ(g, 13.6, 15, 1, k);
      circ(g, 18.4, 15, 1, k);
      line(
        g,
        [
          [13.5, 18.5],
          [16, 19.6],
          [18.5, 18.5],
        ],
        k,
        1,
      );
    },
    whistle: (g, a, b, k) => {
      circ(g, 12, 19, 10, k);
      rect(g, 10, 9, 20, 8, k);
      circ(g, 12, 19, 8, '#f28a1b');
      rect(g, 12, 10.5, 17, 5, '#f28a1b');
      circ(g, 12, 19, 3.6, k);
      rect(g, 17, 9, 4, 3, '#fff');
    },
    hat: (g, a, b, k) => {
      poly(
        g,
        [
          [4, 24],
          [10, 9],
          [20, 3],
          [29, 12],
          [27, 16],
          [21, 12],
          [27, 24],
        ],
        k,
      );
      poly(
        g,
        [
          [6, 23],
          [11, 10],
          [19, 5],
          [26, 11],
          [20, 11],
          [25, 23],
        ],
        a,
      );
      rect(g, 3, 22, 26, 7, '#fff');
      circ(g, 28, 15, 3.8, '#fff');
    },
    skull: (g, a, b, k) => {
      circ(g, 16, 13, 12, b);
      rect(g, 10, 20, 12, 9, b);
      circ(g, 16, 13, 10.4, '#f3f3f3');
      rect(g, 11.5, 20, 9, 7.5, '#f3f3f3');
      circ(g, 11.8, 14, 3.2, k);
      circ(g, 20.2, 14, 3.2, k);
      poly(
        g,
        [
          [16, 17],
          [14.4, 20.5],
          [17.6, 20.5],
        ],
        k,
      );
      [13.5, 16, 18.5].forEach((x) => rect(g, x - 0.5, 23, 1, 4.5, k));
    },
    flame: (g, a, b, k) => {
      poly(
        g,
        [
          [16, 1],
          [22, 9],
          [21, 13],
          [25, 11],
          [27, 20],
          [22, 29],
          [10, 29],
          [5, 20],
          [8, 12],
          [11, 15],
        ],
        k,
      );
      poly(
        g,
        [
          [16, 5],
          [20, 11],
          [19, 16],
          [24, 15],
          [24, 21],
          [20, 27],
          [12, 27],
          [8, 20],
          [10, 16],
          [13, 18],
        ],
        '#f26a1b',
      );
      poly(
        g,
        [
          [16, 14],
          [20, 21],
          [18, 27],
          [13, 27],
          [12, 22],
        ],
        '#ffd23c',
      );
    },
    bolt: (g, a, b, k) => {
      poly(
        g,
        [
          [19, 1],
          [6, 18],
          [14, 18],
          [11, 31],
          [26, 12],
          [17, 12],
        ],
        k,
      );
      poly(
        g,
        [
          [18, 5],
          [9, 16.5],
          [16, 16.5],
          [14, 26],
          [23, 13.5],
          [15, 13.5],
        ],
        b,
      );
    },
    mug: (g, a, b, k) => {
      rect(g, 6, 8, 17, 22, k);
      g.strokeStyle = k;
      g.lineWidth = 4;
      g.beginPath();
      g.arc(23, 18, 6, -PI / 2, PI / 2);
      g.stroke();
      rect(g, 7.5, 12, 14, 16.5, '#f0b12b');
      rect(g, 10, 14, 2, 12, '#ffd878');
      rect(g, 15, 14, 2, 12, '#ffd878');
      [
        [9, 9],
        [14, 7],
        [19, 9],
      ].forEach((p) => circ(g, p[0], p[1], 4, '#fff'));
    },
    duck: (g, a, b, k) => {
      circ(g, 13, 12, 9, k);
      circ(g, 13, 12, 7.5, '#ffd23c');
      poly(
        g,
        [
          [18, 11],
          [29, 13],
          [18, 17],
        ],
        k,
      );
      poly(
        g,
        [
          [19, 12],
          [27, 13.4],
          [19, 15.6],
        ],
        '#f2701b',
      );
      circ(g, 14, 10, 1.7, k);
      poly(
        g,
        [
          [5, 18],
          [26, 20],
          [22, 30],
          [8, 30],
        ],
        k,
      );
      poly(
        g,
        [
          [7, 20],
          [24, 21.5],
          [21, 28.5],
          [9, 28.5],
        ],
        '#ffd23c',
      );
    },
    crown: (g, a, b, k) => {
      poly(
        g,
        [
          [2, 7],
          [10, 15],
          [16, 3],
          [22, 15],
          [30, 7],
          [27, 28],
          [5, 28],
        ],
        k,
      );
      poly(
        g,
        [
          [5, 12],
          [10.5, 18],
          [16, 7],
          [21.5, 18],
          [27, 12],
          [25, 26],
          [7, 26],
        ],
        b,
      );
      circ(g, 16, 21, 2.3, '#d7263d');
      circ(g, 10.5, 22, 1.7, a);
      circ(g, 21.5, 22, 1.7, a);
    },
  };
  let crest = null;
  const loadImg = (src) =>
    new Promise((ok) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ok(null);
      i.src = src;
    });
  const ready = root.CREST
    ? Promise.all([loadImg(root.CREST.small), loadImg(root.CREST.big)]).then(([a, b]) => {
        crest = a;
        crestBig = b;
      })
    : Promise.resolve();
  let crestBig = null;
  const cache = {};
  function logo(team) {
    // 32x32, hard edges
    const key = team.logo + team.col.join();
    if (cache[key]) return cache[key];
    if (team.logo === 'devil' && crestBig) {
      const q = cv(96, 96);
      q.getContext('2d').drawImage(crestBig, 0, 0);
      return (cache[key] = q);
    }
    const c = cv(32, 32),
      g = c.getContext('2d');
    (LOGO[team.logo] || LOGO.star)(
      g,
      team.col[0],
      readable(team.col[0], team.col[1], team.col[2]),
      lum(team.col[3]) < 0.5 ? team.col[3] : '#17181c',
    );
    const d = g.getImageData(0, 0, 32, 32);
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 110 ? 255 : 0;
    g.putImageData(d, 0, 0);
    return (cache[key] = c);
  }
  const urls = {};
  function logoURL(team) {
    const k = team.logo + team.col.join();
    return (urls[k] = urls[k] || logo(team).toDataURL());
  }

  // Paint a jersey pattern on any rectangle. Used by the 3D torso and by the menu swatches.
  function pattern(g, t, x, y, w, h) {
    const [a, b, c] = t.col;
    rect(g, x, y, w, h, a);
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    switch (t.pat) {
      case 'devils': {
        const alt = lum(a) > 0.5;
        rect(g, x, y + h * 0.84, w, h * 0.16, c);
        rect(g, x, y + h * 0.66, w, h * 0.09, b);
        if (alt) {
          rect(g, x, y + h * 0.75, w, h * 0.09, b);
          rect(g, x, y + h * 0.66, w, h * 0.09, a);
          rect(g, x, y, w, h * 0.14, b);
        }
        break;
      }
      case 'hoops':
        rect(g, x, y + h * 0.68, w, h * 0.2, b);
        rect(g, x, y + h * 0.74, w, h * 0.07, c);
        break;
      case 'stripes':
        for (let i = 0; i < 8; i++) rect(g, x + (w * i) / 8, y, w / 16, h, b);
        break;
      case 'pinstripe':
        for (let i = 0; i < 16; i++) rect(g, x + (w * i) / 16, y, max(1, w / 64), h, b);
        rect(g, x, y + h * 0.9, w, h * 0.1, b);
        break;
      case 'yoke':
        rect(g, x, y, w, h * 0.24, b);
        rect(g, x, y + h * 0.24, w, h * 0.05, c);
        rect(g, x, y + h * 0.85, w, h * 0.15, b);
        break;
      case 'sash':
        for (const o of [0.5, 0])
          poly(
            g,
            [
              [x + w * (o + 0.02), y + h],
              [x + w * (o + 0.14), y + h],
              [x + w * (o + 0.48), y],
              [x + w * (o + 0.36), y],
            ],
            b,
          );
        break;
      case 'chest':
        rect(g, x, y + h * 0.36, w, h * 0.3, b);
        rect(g, x, y + h * 0.33, w, h * 0.04, c);
        rect(g, x, y + h * 0.65, w, h * 0.04, c);
        break;
      case 'wave':
        for (let i = 0; i < 16; i++) {
          const yy = h * 0.7 + sin((i / 16) * PI * 8) * h * 0.06;
          rect(g, x + (i * w) / 16, y + yy, w / 16 + 1, h, b);
          rect(g, x + (i * w) / 16, y + yy, w / 16 + 1, h * 0.06, c);
        }
        break;
      case 'argyle':
      case 'diamond':
        for (let i = 0; i < 8; i++) {
          const cx = x + (w * (i + 0.5)) / 8,
            cy = y + h * 0.6,
            r = w / 16;
          poly(
            g,
            [
              [cx, cy - r * 2.2],
              [cx + r, cy],
              [cx, cy + r * 2.2],
              [cx - r, cy],
            ],
            i % 2 ? b : c,
          );
        }
        break;
      case 'checker':
        for (let i = 0; i < 16; i++)
          for (let j = 0; j < 3; j++)
            if ((i + j) % 2) rect(g, x + (w * i) / 16, y + h * (0.64 + j * 0.12), w / 16 + 0.5, h * 0.12, b);
        break;
      case 'ref':
        for (let i = 0; i < 8; i++) rect(g, x + (w * i) / 8, y, w / 16, h, '#111');
        break;
      case 'fur':
        rect(g, x, y + h * 0.86, w, h * 0.14, '#fff');
        for (const u of [0.25, 0.75]) rect(g, x + w * u - w * 0.02, y, w * 0.04, h, '#fff');
        rect(g, x, y + h * 0.66, w, h * 0.09, '#111');
        break;
      case 'flame':
        for (let i = 0; i < 16; i++) {
          const hh = h * (0.2 + 0.2 * abs(sin(i * 2.4)));
          poly(
            g,
            [
              [x + (w * i) / 16, y + h],
              [x + (w * (i + 1)) / 16, y + h],
              [x + (w * (i + 0.5)) / 16, y + h - hh],
            ],
            b,
          );
        }
        break;
    }
    g.restore();
  }
  const pix = '"Arial Black", Impact, sans-serif';
  function jersey(t, num, name) {
    // 128x64 wrap: back centred at u=.25, front at u=.75
    const c = cv(256, 128),
      g = c.getContext('2d');
    g.scale(2, 2);
    pattern(g, t, 0, 0, 128, 64);
    const ink = readable(t.col[0], t.col[1], t.col[2]),
      edge = lum(ink) > 0.5 ? '#14151a' : '#ffffff';
    const busy = ![
      'devils',
      'plain',
      'hoops',
      'yoke',
      'sash',
      'wave',
      'flame',
      'argyle',
      'checker',
      'diamond',
      'fur',
    ].includes(t.pat);
    if (busy) {
      rect(g, 15, 17, 34, 34, t.col[0]);
      if (t.pat === 'ref') {
        rect(g, 15, 17, 34, 34, '#111');
      }
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 32px ' + pix;
    const s = String(num),
      ii = t.pat === 'ref' ? '#fff' : ink;
    g.lineWidth = 5;
    g.strokeStyle = t.pat === 'ref' ? '#111' : edge;
    g.lineJoin = 'round';
    g.strokeText(s, 32, 36, 36);
    g.fillStyle = ii;
    g.fillText(s, 32, 36, 36);
    if (name) {
      rect(g, 6, 9, 52, 9, t.col[0]);
      g.font = '900 9px ' + pix;
      g.fillStyle = readable(t.col[0], t.col[1], t.col[2]);
      g.fillText(name.toUpperCase().slice(0, 11), 32, 14, 50);
    }
    if (t.logo === 'devil') {
      g.imageSmoothingEnabled = true;
      g.drawImage(logo(t), 74, 7, 44, 38);
    } else {
      circ(g, 96, 30, 15, t.pat === 'plain' ? t.col[1] : t.col[0]);
      g.imageSmoothingEnabled = false;
      g.drawImage(logo(t), 80, 14, 32, 32);
    }
    rect(g, 0, 61, 128, 3, t.col[2]);
    // light on the shoulders, shade under the arms and a few creases
    const dk = 'rgba(0,0,10,',
      lt = lum(t.col[0]) > 0.35 ? 'rgba(255,255,255,' : 'rgba(190,205,255,';
    for (const u of [0, 64, 128])
      for (let i = 0; i < 5; i++) rect(g, u - 10 + i * 2, 12, 20 - i * 4, 52, dk + 0.07 + ')');
    for (let i = 0; i < 4; i++) rect(g, 0, 0, 128, 9 - i * 2, lt + 0.06 + ')');
    for (const [x, y, w, h] of [
      [4, 50, 13, 9],
      [60, 46, -12, 12],
      [22, 56, 9, 6],
      [68, 50, 12, 9],
      [122, 46, -12, 12],
      [100, 55, 11, 6],
      [84, 57, -9, 4],
    ]) {
      line(
        g,
        [
          [x, y],
          [x + w * 0.5, y + h * 0.7],
          [x + w, y + h],
        ],
        dk + '.3)',
        1.5,
      );
      line(
        g,
        [
          [x, y - 1.5],
          [x + w * 0.5, y + h * 0.7 - 1.5],
          [x + w, y + h - 1.5],
        ],
        lt + '.13)',
        1,
      );
    }
    rect(g, 0, 60, 128, 1, dk + '.25)');
    return c;
  }
  function tube(g, t) {
    const lt = lum(t.col[0]) > 0.35 ? 'rgba(255,255,255,.13)' : 'rgba(190,205,255,.1)';
    rect(g, 0, 0, 4, 32, 'rgba(0,0,10,.2)');
    rect(g, 10, 0, 3, 32, lt);
    for (const y of [2, 19, 26]) rect(g, 3, y, 9, 1, 'rgba(0,0,10,.22)');
    return g.canvas;
  }
  function sleeve(t) {
    const c = cv(16, 32),
      g = c.getContext('2d');
    rect(g, 0, 0, 16, 32, t.col[0]);
    if (t.pat === 'yoke') rect(g, 0, 20, 16, 12, t.col[1]);
    if (t.pat === 'ref') for (let i = 0; i < 4; i++) rect(g, i * 4, 0, 2, 32, '#111');
    if (t.pat === 'devils') {
      rect(g, 0, 6, 16, 9, t.col[1]);
      rect(g, 0, 0, 16, 6, t.col[2]);
      if (lum(t.col[0]) > 0.5) rect(g, 0, 24, 16, 8, t.col[1]);
      return tube(g, t);
    }
    rect(g, 0, 7, 16, 5, t.col[1]);
    rect(g, 0, 12, 16, 2, t.col[2]);
    return tube(g, t);
  }
  function sock(t) {
    const c = cv(16, 32),
      g = c.getContext('2d');
    rect(g, 0, 0, 16, 32, t.col[0]);
    rect(g, 0, 10, 16, 8, t.col[1]);
    rect(g, 0, 13, 16, 2, t.col[2]);
    return tube(g, t);
  }
  const SKIN = ['#f2c39b', '#e0a878', '#b97a4c', '#8a5532', '#5e3a22'],
    HAIR = ['#2a1a10', '#6b4423', '#c98f3c', '#d9cdb8', '#8c2f14', '#141414'];
  function face(p) {
    // 64x32 wrap, front at u=.75
    const c = cv(64, 32),
      g = c.getContext('2d'),
      sk = SKIN[p.skin],
      hr = HAIR[p.hair];
    rect(g, 0, 0, 64, 32, sk);
    rect(g, 8, 0, 18, 24, hr);
    rect(g, 0, 0, 64, 9, hr);
    const X = 48,
      sh = shade(sk, -0.16);
    rect(g, X - 13, 9, 26, 2, sh); // under the helmet
    rect(g, X - 15, 12, 3, 16, sh); // the sides of the face
    rect(g, X + 12, 12, 3, 16, sh);
    rect(g, X - 11, 18, 5, 3, shade(sk, 0.14)); // cheeks
    rect(g, X + 6, 18, 5, 3, shade(sk, 0.14));
    rect(g, X - 13, 28, 26, 4, sh); // under the chin
    rect(g, X - 10, 17, 6, 1, sh);
    rect(g, X + 4, 17, 6, 1, sh);
    rect(g, X - 9, 12, 6, 5, '#fff');
    rect(g, X + 3, 12, 6, 5, '#fff');
    rect(g, X - 6, 13, 3, 4, '#1b1b22');
    rect(g, X + 3, 13, 3, 4, '#1b1b22');
    rect(g, X - 10, 9, 7, 2, hr);
    rect(g, X + 3, 9, 7, 2, hr);
    rect(g, X + 1, 14, 1, 7, shade(sk, -0.26));
    rect(g, X - 1, 14, 2, 6, shade(sk, 0.12));
    rect(g, X - 2, 20, 4, 1, shade(sk, -0.26));
    rect(g, X - 6, 13, 1, 1, '#fff');
    rect(g, X + 3, 13, 1, 1, '#fff');
    if (p.face === 1) {
      rect(g, X - 11, 21, 22, 11, hr);
      rect(g, X - 4, 23, 8, 3, '#a5433a');
    } else if (p.face === 2) {
      rect(g, X - 7, 21, 14, 3, hr);
      rect(g, X - 4, 25, 8, 2, '#8c332d');
    } else if (p.face === 3) {
      rect(g, X - 5, 23, 10, 4, '#3a1512');
      rect(g, X - 4, 23, 8, 2, '#fff');
      rect(g, X, 23, 2, 2, '#3a1512');
    } else if (p.face === 4) {
      rect(g, X - 5, 24, 10, 2, '#8c332d');
      rect(g, X + 5, 18, 5, 2, '#f3efe2');
    } else rect(g, X - 4, 24, 9, 2, '#9c4038');
    return c;
  }
  // Menu portrait: head and shoulders at 40x40
  const pc = {};
  function portrait(p, t) {
    const k = p.id + p.skin + p.hair + p.face + t.col.join() + t.pat;
    if (pc[k]) return pc[k];
    const c = cv(40, 40),
      g = c.getContext('2d'),
      sk = SKIN[p.skin],
      hr = HAIR[p.hair];
    rect(g, 0, 0, 40, 40, shade(t.col[0], lum(t.col[0]) > 0.6 ? -0.25 : 0.28));
    poly(
      g,
      [
        [2, 40],
        [6, 30],
        [15, 27],
        [25, 27],
        [34, 30],
        [38, 40],
      ],
      t.col[0],
    );
    poly(
      g,
      [
        [14, 27],
        [20, 33],
        [26, 27],
      ],
      t.col[1],
    );
    rect(g, 16, 24, 8, 5, shade(sk, -0.2));
    if (p.hair < 3) rect(g, 9, 14, 22, 13, hr);
    g.drawImage(face(p), 35, 6, 26, 26, 11, 9, 18, 18);
    const hc = lum(t.col[3]) > 0.7 ? t.col[0] : t.col[3];
    if (p.pos === 'G') {
      rect(g, 9, 5, 22, 24, t.col[0]);
      rect(g, 13, 12, 14, 10, '#1b1b22');
      rect(g, 15, 14, 4, 3, '#fff');
      rect(g, 21, 14, 4, 3, '#fff');
      for (let i = 0; i < 4; i++) rect(g, 13 + i * 4.3, 12, 1, 10, '#c9d0d4');
      rect(g, 13, 17, 14, 1, '#c9d0d4');
      rect(g, 9, 5, 22, 3, t.col[1]);
    } else {
      g.fillStyle = hc;
      g.beginPath();
      g.arc(20, 14, 11.5, PI, 0);
      g.fill();
      rect(g, 8.5, 12, 23, 3, hc);
      rect(g, 18, 3, 4, 6, shade(hc, 0.3));
    }
    return (pc[k] = c.toDataURL());
  }
  function jerseyIcon(t, num) {
    const c = cv(48, 48),
      g = c.getContext('2d'),
      o = cv(48, 48),
      q = o.getContext('2d');
    poly(
      q,
      [
        [14, 4],
        [34, 4],
        [47, 14],
        [42, 26],
        [36, 22],
        [36, 45],
        [12, 45],
        [12, 22],
        [6, 26],
        [1, 14],
      ],
      '#000',
    );
    pattern(g, { ...t, pat: t.pat }, 0, 2, 96, 44);
    g.font = '900 17px ' + pix;
    g.textAlign = 'center';
    if (num == null) g.drawImage(logo(t), 12, 10, 24, 24);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(o, 0, 0);
    g.globalCompositeOperation = 'destination-over';
    poly(
      g,
      [
        [13, 2],
        [35, 2],
        [48, 13],
        [43, 29],
        [38, 26],
        [38, 47],
        [10, 47],
        [10, 26],
        [5, 29],
        [0, 13],
      ],
      '#14151a',
    );
    return c.toDataURL();
  }

  /* ---------- rink art ---------- */
  function court(V, home, L, W, tall) {
    // 1024x512 for 50x25 m
    const R = root.SIM.R,
      c = cv(1024, 512),
      g = c.getContext('2d'),
      sx = 1024 / (2 * L),
      sy = 512 / (2 * W),
      X = (x) => (x + L) * sx,
      Y = (z) => (z + W) * sy;
    rect(g, 0, 0, 1024, 512, V.court[0]);
    const r = root.DATA.rng(7);
    for (let i = 0; i < 50; i++)
      for (let j = 0; j < 25; j++) {
        rect(g, i * 20.48, j * 20.48, 20.5, 20.5, (i + j) % 2 ? V.court[0] : V.court[1]);
        if (r() < 0.13) rect(g, i * 20.48, j * 20.48, 20.5, 20.5, 'rgba(255,255,255,.035)');
        if (r() < 0.1) rect(g, i * 20.48, j * 20.48, 20.5, 20.5, 'rgba(0,0,0,.05)');
      }
    const asphalt = V.name === 'Car Park C';
    if (asphalt)
      for (let i = 0; i < 9000; i++)
        rect(g, floor(r() * 1024), floor(r() * 512), 1, 1, r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.13)');
    else {
      // sport tiles: a groove between them, and light catching one side of it
      for (let i = 0; i <= 50; i++) {
        rect(g, Math.round(i * 20.48), 0, 1, 512, 'rgba(0,0,0,.13)');
        rect(g, Math.round(i * 20.48) + 1, 0, 1, 512, 'rgba(255,255,255,.07)');
      }
      for (let j = 0; j <= 25; j++) {
        rect(g, 0, Math.round(j * 20.48), 1024, 1, 'rgba(0,0,0,.13)');
        rect(g, 0, Math.round(j * 20.48) + 1, 1024, 1, 'rgba(255,255,255,.07)');
      }
    }
    // wheel marks: long thin curves, most of them in front of the nets and round the dots
    for (let i = 0; i < 90; i++) {
      const q = r() < 0.7 ? (r() < 0.5 ? 1 : -1) * (12 + r() * 8) : (r() - 0.5) * 40,
        z = (r() - 0.5) * 20,
        a = r() * 6.3,
        w = 0.4 + r() * 1.1,
        rad = 16 + r() * 60;
      g.strokeStyle = r() < 0.6 ? 'rgba(0,0,0,.1)' : 'rgba(255,255,255,.09)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(X(q), Y(z), rad, a, a + w);
      g.stroke();
      g.beginPath();
      g.arc(X(q), Y(z), rad + 3, a + 0.05, a + w);
      g.stroke();
    }
    if (asphalt) {
      g.globalAlpha = 0.28;
      for (let i = 0; i < 16; i++) {
        rect(g, 40 + i * 62, 0, 5, 118, '#fff');
        rect(g, 40 + i * 62, 394, 5, 118, '#fff');
      }
      g.globalAlpha = 0.5;
      line(
        g,
        [
          [600, 40],
          [640, 90],
          [690, 110],
          [720, 170],
        ],
        '#33363b',
        3,
      );
      line(
        g,
        [
          [250, 420],
          [300, 400],
          [330, 350],
        ],
        '#33363b',
        3,
      );
      circ(g, 790, 390, 22, 'rgba(0,0,0,.25)');
      g.globalAlpha = 1;
    }
    const red = '#d7263d',
      LN = V.line;
    const ring = (x, z, r0, col, w) => {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.beginPath();
      g.ellipse(X(x), Y(z), r0 * sx, r0 * sy, 0, 0, 7);
      g.stroke();
    };
    for (const q of [-1, 1]) {
      rect(g, X(q * 7.7) - 6, 0, 12, 512, 'rgba(255,255,255,.55)');
      rect(g, X(q * 7.7) - 4, 0, 8, 512, '#2450b8');
    }
    rect(g, X(0) - 5, 0, 10, 512, red);
    for (let i = 0; i < 26; i++) rect(g, X(0) - 2, i * 20, 4, 8, '#fff');
    ring(0, 0, 3.6, LN, 5);
    [
      [14, 6.2],
      [14, -6.2],
      [-14, 6.2],
      [-14, -6.2],
    ].forEach((d) => {
      ring(d[0], d[1], 3.4, red, 4);
      circ(g, X(d[0]), Y(d[1]), 7, red);
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          rect(g, X(d[0] + a * 0.7) - 8 * (a < 0), Y(d[1] + b * 0.35) - 1, 10, 3, LN);
        }
    });
    for (const q of [-1, 1]) {
      rect(g, X(q * R.GL) - 2.5, 0, 5, 512, red);
      g.fillStyle = '#7fc4e8';
      g.strokeStyle = red;
      g.lineWidth = 4;
      g.beginPath();
      g.ellipse(X(q * R.GL), Y(0), 2.1 * sx, 2.1 * sy, 0, q > 0 ? PI / 2 : -PI / 2, q > 0 ? PI * 1.5 : PI / 2);
      g.closePath();
      g.fill();
      g.stroke();
    }
    g.imageSmoothingEnabled = false;
    g.globalAlpha = 0.92;
    circ(g, X(0), Y(0), 58, shade(V.court[0], -0.28));
    rect(g, X(0) - 5, Y(0) - 58, 10, 116, red);
    g.save();
    g.translate(X(0), Y(0));
    if (tall) g.rotate(PI / 2);
    g.drawImage(logo(home), -48, -48, 96, 96);
    g.restore();
    g.globalAlpha = 1;
    return c;
  }
  const ADS = [
    ['PYLON LAGER', '#f26a1b', '#fff'],
    ["BIG DAVE'S TAX & VAPE", '#26203a', '#7ee0c0'],
    ['SLICE KING PIZZA', '#d7263d', '#ffe27a'],
    ['REGRET TATTOO', '#111', '#fff'],
    ['DISCOUNT KNEES', '#1657a6', '#fff'],
    ['MUFFLER BROS', '#f5c21b', '#111'],
    ['WHEEL GOOD BEARINGS', '#1f6b45', '#fff'],
    ["NANA'S PEROGIES", '#7c4fa3', '#fff'],
    ['24H LAUNDROMAT', '#fff', '#1657a6'],
    ['CASH 4 STICKS', '#e8f06a', '#111'],
  ];
  function boards() {
    const c = cv(1024, 64),
      g = c.getContext('2d');
    rect(g, 0, 0, 1024, 64, '#f3efe2');
    rect(g, 0, 50, 1024, 14, '#f5c21b');
    rect(g, 0, 0, 1024, 3, '#1657a6');
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    ADS.slice(0, 8).forEach((a, i) => {
      const x = i * 128 + 6;
      rect(g, x, 9, 116, 34, a[1]);
      g.fillStyle = a[2];
      g.font = '900 ' + (a[0].length > 14 ? 12 : 17) + 'px ' + pix;
      const w = a[0].split(' ');
      if (w.length > 1 && a[0].length > 9) {
        const m = Math.ceil(w.length / 2);
        g.fillText(w.slice(0, m).join(' '), x + 58, 19, 108);
        g.fillText(w.slice(m).join(' '), x + 58, 34, 108);
      } else g.fillText(a[0], x + 58, 27, 108);
      rect(g, i * 128, 0, 1, 64, '#b9b29c');
      g.fillStyle = 'rgba(60,40,30,.22)';
      for (let k = 0; k < 5; k++) g.fillRect(i * 128 + ((k * 53 + i * 31) % 120), 44 + ((k * 7) % 6), 9, 1);
    });
    return c;
  }
  function crowd(density, cols, seed) {
    // 21 people across, each 24 by 64, on seats
    const c = cv(512, 64),
      g = c.getContext('2d'),
      r = root.DATA.rng(seed || 3),
      pick = (a) => a[floor(r() * a.length)];
    for (let i = 0; i < 21; i++) {
      const here = r() < density,
        x = 4 + i * 24,
        col = pick(cols),
        sk = pick(SKIN),
        hr = pick(HAIR),
        up = r() < 0.28,
        y = 2 * floor(r() * 4) + floor(r() * 2),
        hat = r(),
        prop = r();
      if (!here) continue;
      rect(g, x + 1, 32 + y, 18, 32, col); // body, lit from one side
      rect(g, x + 14, 33 + y, 5, 31, shade(col, -0.25));
      rect(g, x + 2, 32 + y, 5, 2, shade(col, 0.3));
      rect(g, x + 7, 30 + y, 6, 4, shade(sk, -0.2)); // neck
      rect(g, x + 5, 16 + y, 10, 14, sk);
      rect(g, x + 13, 17 + y, 2, 13, shade(sk, -0.2));
      rect(g, x + 7, 21 + y, 2, 2, '#1b1b22');
      rect(g, x + 11, 21 + y, 2, 2, '#1b1b22');
      up ? rect(g, x + 7, 25 + y, 6, 4, '#4a1a18') : rect(g, x + 8, 26 + y, 4, 1, '#8c332d');
      if (hat < 0.3) {
        const h = pick(cols);
        rect(g, x + 4, 12 + y, 12, 6, h);
        rect(g, x + 4, 17 + y, 15, 2, shade(h, -0.3)); // cap
      } else if (hat < 0.45) {
        const h = pick(cols);
        rect(g, x + 4, 11 + y, 12, 7, h);
        rect(g, x + 4, 16 + y, 12, 2, shade(h, 0.35)); // beanie
        rect(g, x + 8, 8 + y, 4, 3, '#fff');
      } else {
        rect(g, x + 4, 12 + y, 12, 5, hr);
        rect(g, x + 4, 16 + y, 2, hat < 0.7 ? 12 : 4, hr);
        if (hat < 0.7) rect(g, x + 14, 16 + y, 2, 12, hr);
      }
      if (r() < 0.3) {
        rect(g, x + 5, 31 + y, 10, 4, cols[0]); // scarf
        rect(g, x + 6, 33 + y, 3, 10, cols[1]);
      }
      if (up) {
        rect(g, x - 2, 14 + y, 4, 22, col);
        rect(g, x - 2, 9 + y, 4, 6, sk);
        rect(g, x + 18, 14 + y, 4, 22, shade(col, -0.25));
        if (prop < 0.3) {
          rect(g, x + 15, y, 8, 14, cols[0]); // foam finger
          rect(g, x + 17, 0, 3, 6 + y, cols[0]);
        } else rect(g, x + 18, 9 + y, 4, 6, sk);
      } else {
        rect(g, x + 1, 42 + y, 14, 4, shade(col, -0.35));
        rect(g, x + 8, 40 + y, 5, 7, prop < 0.4 ? '#f4c531' : prop < 0.6 ? '#fff' : sk); // a drink, a cup or just hands
        if (prop < 0.4) rect(g, x + 8, 39 + y, 5, 2, '#fff');
      }
    }
    return c;
  }
  function sky(key) {
    const c = cv(512, 128),
      g = c.getContext('2d'),
      r = root.DATA.rng(11);
    const G = (a) => {
      const l = g.createLinearGradient(0, 0, 0, 128);
      a.forEach((s) => l.addColorStop(s[0], s[1]));
      g.fillStyle = l;
      g.fillRect(0, 0, 512, 128);
    };
    if (key === 'beach') {
      G([
        [0, '#3a4fa0'],
        [0.4, '#d9688a'],
        [0.66, '#ffb35c'],
        [0.72, '#ffe0a0'],
      ]);
      circ(g, 256, 88, 17, '#fff2c0');
      rect(g, 0, 92, 512, 36, '#2f6fa8');
      for (let i = 0; i < 90; i++)
        rect(g, r() * 512, 93 + r() * 30, 4 + r() * 14, 1, r() < 0.5 ? '#ffcf8a' : '#5a94c8');
      for (let i = 0; i < 7; i++) rect(g, r() * 512, 18 + r() * 45, 30 + r() * 60, 2, 'rgba(255,220,200,.45)');
    } else if (key === 'lot') {
      G([
        [0, '#0b0f2a'],
        [0.6, '#2b2f63'],
        [0.85, '#7a4a78'],
        [1, '#c96f5e'],
      ]);
      for (let i = 0; i < 70; i++) rect(g, r() * 512, r() * 60, 1, 1, '#fff');
      circ(g, 400, 24, 9, '#f5efd0');
      circ(g, 396, 22, 8, '#10143a');
      for (let i = 0; i < 34; i++) {
        const x = i * 15.5,
          h = 18 + r() * 46;
        rect(g, x, 128 - h, 14, h, '#12142c');
        for (let k = 0; k < h / 6; k++)
          for (let q = 0; q < 3; q++)
            if (r() < 0.4) rect(g, x + 2 + q * 4, 130 - h + k * 6, 2, 3, r() < 0.7 ? '#ffd56a' : '#7fd0ff');
      }
    } else if (key === 'arena') {
      G([
        [0, '#05060c'],
        [1, '#161a2c'],
      ]);
      for (let i = 0; i < 1500; i++) {
        const y = 40 + r() * 88;
        rect(g, r() * 512, y, 2, 2, ['#5b2a3a', '#2a3a6b', '#6b5a3a', '#3a3a48', '#7a7a8a'][floor(r() * 5)]);
      }
      for (let i = 0; i < 40; i++) rect(g, r() * 512, 40 + r() * 80, 2, 2, '#fff');
    } else {
      G([
        [0, '#241a16'],
        [1, '#5a4030'],
      ]);
      for (let i = 0; i < 32; i++) rect(g, i * 16, 30, 15, 98, i % 2 ? '#7d3024' : '#8a3729');
      for (let i = 0; i < 4; i++) {
        rect(g, 20 + i * 128, 48, 60, 34, '#241a16');
        rect(g, 23 + i * 128, 51, 26, 28, '#e8c98a');
        rect(g, 51 + i * 128, 51, 26, 28, '#e8c98a');
      }
      rect(g, 0, 28, 512, 4, '#d9d0c0');
    }
    return c;
  }
  function netTex() {
    const c = cv(32, 32),
      g = c.getContext('2d');
    g.strokeStyle = '#f4f4f4';
    g.lineWidth = 1.6;
    for (let i = 0; i <= 32; i += 8) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 32);
      g.moveTo(0, i);
      g.lineTo(32, i);
      g.stroke();
    }
    return c;
  }
  function fence() {
    const c = cv(32, 32),
      g = c.getContext('2d');
    g.strokeStyle = '#a9b2b8';
    g.lineWidth = 2;
    g.beginPath();
    for (let i = -32; i < 64; i += 16) {
      g.moveTo(i, 0);
      g.lineTo(i + 32, 32);
      g.moveTo(i + 32, 0);
      g.lineTo(i, 32);
    }
    g.stroke();
    return c;
  }
  // Rink glass: nearly clear, with a couple of slanted streaks of light on it.
  function glass() {
    const c = cv(64, 64),
      g = c.getContext('2d');
    rect(g, 0, 0, 64, 64, 'rgba(255,255,255,.36)');
    for (const [x, w, a] of [
      [6, 12, 0.62],
      [22, 4, 0.55],
      [44, 7, 0.5],
    ])
      poly(
        g,
        [
          [x, 64],
          [x + w, 64],
          [x + w + 22, 0],
          [x + 22, 0],
        ],
        `rgba(255,255,255,${a})`,
      );
    rect(g, 0, 0, 64, 2, '#fff');
    return c;
  }
  function blob() {
    const c = cv(32, 32),
      g = c.getContext('2d');
    circ(g, 16, 16, 15, '#000');
    return c;
  }
  function ringTex(kind) {
    const c = cv(64, 64),
      g = c.getContext('2d');
    g.strokeStyle = '#fff';
    if (kind === 'ring') {
      g.lineWidth = 7;
      g.beginPath();
      g.arc(32, 32, 25, 0, 7);
      g.stroke();
      poly(
        g,
        [
          [63, 32],
          [48, 22],
          [48, 42],
        ],
        '#fff',
      );
    } else if (kind === 'hoop') {
      g.lineWidth = 4;
      g.beginPath();
      g.arc(32, 32, 28, 0, 7);
      g.stroke();
    } else if (kind === 'spot' || kind === 'band') {
      g.fillStyle = 'rgba(255,255,255,.3)';
      g.lineWidth = 4;
      const sq = kind === 'band';
      g.beginPath();
      sq ? g.rect(2, 2, 60, 60) : g.arc(32, 32, 29, 0, 7);
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = 'rgba(255,255,255,.4)';
      for (let i = -64; i < 64; i += 16)
        poly(
          g,
          [
            [i, 64],
            [i + 7, 64],
            [i + 71, 0],
            [i + 64, 0],
          ],
          'rgba(255,255,255,.35)',
        );
      g.restore();
      g.stroke();
    } else if (kind === 'dash') {
      g.lineWidth = 5;
      g.setLineDash([12, 9]);
      g.beginPath();
      g.arc(32, 32, 25, 0, 7);
      g.stroke();
    } else {
      g.lineWidth = 6;
      g.beginPath();
      g.arc(32, 32, 18, 0, 7);
      g.stroke();
      g.fillStyle = '#fff';
      for (const a of [0, 1, 2, 3]) {
        g.save();
        g.translate(32, 32);
        g.rotate((a * PI) / 2);
        g.fillRect(12, -3, 20, 6);
        g.restore();
      }
      circ(g, 32, 32, 3, '#fff');
    }
    return c;
  }
  function banner(txt, a, b) {
    const c = cv(64, 32),
      g = c.getContext('2d');
    rect(g, 0, 0, 64, 32, a);
    rect(g, 2, 2, 60, 28, b);
    rect(g, 4, 4, 56, 24, a);
    g.fillStyle = b;
    g.font = '900 11px ' + pix;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const w = txt.split('\n');
    w.forEach((s, i) => g.fillText(s, 32, w.length > 1 ? 11 + i * 11 : 17, 52));
    return c;
  }
  root.ART = {
    ready,
    cv,
    hex,
    rgb,
    shade,
    lum,
    readable,
    logo,
    logoURL,
    LOGO,
    pattern,
    jersey,
    sleeve,
    sock,
    face,
    portrait,
    jerseyIcon,
    court,
    boards,
    crowd,
    sky,
    netTex,
    fence,
    glass,
    blob,
    ringTex,
    banner,
    SKIN,
    HAIR,
    ADS,
  };
})(window);
