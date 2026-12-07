export const WORLD = {
  width: 420,
  height: 640,
  wallPad: 10,
  floorY: 630,
  dangerY: 132,
  spawnY: 56,
};

export const SLIME_TIERS = [
  {
    name: '薄荷豆',
    radius: 17,
    nodes: 14,
    score: 2,
    fill: '#8bf2e4',
    highlight: '#c8fff7',
    shade: '#4ecbb9',
    cheek: 'rgba(255, 118, 150, 0.45)',
    note: 523.25, // C5
  },
  {
    name: '青柠冻',
    radius: 23,
    nodes: 16,
    score: 4,
    fill: '#9be86b',
    highlight: '#d6ffad',
    shade: '#68bf3b',
    cheek: 'rgba(255, 118, 150, 0.45)',
    note: 587.33, // D5
  },
  {
    name: '布丁黄',
    radius: 30,
    nodes: 16,
    score: 8,
    fill: '#ffe066',
    highlight: '#fff3b8',
    shade: '#f0b82e',
    cheek: 'rgba(255, 108, 128, 0.48)',
    note: 659.25, // E5
  },
  {
    name: '晴空蓝',
    radius: 38,
    nodes: 18,
    score: 12,
    fill: '#7ad1ff',
    highlight: '#c7ecff',
    shade: '#46a8e8',
    cheek: 'rgba(255, 120, 155, 0.46)',
    note: 783.99, // G5
  },
  {
    name: '蜜桃粉',
    radius: 47,
    nodes: 20,
    score: 22,
    fill: '#ff8fab',
    highlight: '#ffc7d6',
    shade: '#e85d83',
    cheek: 'rgba(255, 65, 105, 0.35)',
    note: 880.0, // A5
  },
  {
    name: '芋泥紫',
    radius: 57,
    nodes: 20,
    score: 38,
    fill: '#b58cff',
    highlight: '#dec7ff',
    shade: '#8658e8',
    cheek: 'rgba(255, 120, 165, 0.45)',
    note: 1046.5, // C6
  },
  {
    name: '珊瑚橘',
    radius: 69,
    nodes: 22,
    score: 56,
    fill: '#ff7d63',
    highlight: '#ffbca8',
    shade: '#e65038',
    cheek: 'rgba(255, 225, 120, 0.36)',
    note: 1174.66, // D6
  },
  {
    name: '翡翠绿',
    radius: 82,
    nodes: 24,
    score: 88,
    fill: '#4ce0b9',
    highlight: '#a6ffea',
    shade: '#21b892',
    cheek: 'rgba(255, 118, 155, 0.48)',
    note: 1318.51, // E6
  },
  {
    name: '杏子橙',
    radius: 96,
    nodes: 26,
    score: 128,
    fill: '#ffb066',
    highlight: '#ffe0b8',
    shade: '#eb832d',
    cheek: 'rgba(255, 92, 120, 0.42)',
    note: 1567.98, // G6
  },
  {
    name: '浆果莓',
    radius: 112,
    nodes: 28,
    score: 188,
    fill: '#ea6fd4',
    highlight: '#ffc4f4',
    shade: '#c23eab',
    cheek: 'rgba(255, 220, 130, 0.38)',
    note: 1760.0, // A6
  },
  {
    name: '黄金史莱姆王',
    radius: 128,
    nodes: 30,
    score: 300,
    fill: '#ffe46b',
    highlight: '#fff9cc',
    shade: '#f0ae22',
    cheek: 'rgba(255, 100, 120, 0.5)',
    note: 2093.0, // C7
    isKing: true,
  },
];
