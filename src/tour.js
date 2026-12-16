export const notes = {
  1: ['Zhengda Guangming Hall', '沿中轴看层层院落，古松后是正殿的屋脊。', 'Follow the courtyards along the central axis to the roof behind the pines.'],
  2: ['Jiuzhou Qingyan', '越过前湖，看看殿宇如何沿岛岸展开。', 'Look across the Front Lake at the halls lining the island shore.'],
  3: ['Sky Above and Below', '楼阁临水，天光在檐上与水中相接。', 'At the pavilion, the sky meets its reflection in the lake.'],
  4: ['Penglai Isles', '从南码头的石阶向上看，殿阁藏在岛上树丛间。', 'Trace the southern landing steps up to the halls among the trees.'],
  5: ['Fanghu Wonderland', '沿水边寻找拱桥，再顺着长廊看向主殿。', 'Find the arched bridge and follow the gallery to the main hall.'],
  6: ['Xieqiqu · South', '隔湖看两端的八角楼，水池勾出庭院的中线。', 'Across the lake, two octagonal wings frame the central pool.'],
  7: ['Garden Maze', '从上方找一条通往中心圆亭的路。', 'From above, trace a path to the round pavilion at the centre.'],
  8: ['Haiyantang · West', '两道弧形石阶环抱水池，兽首分列两侧。', 'Curved stairs embrace the pool flanked by zodiac fountains.'],
  9: ['Grand Fountain', '从观水法的方向，透过水柱看背后的石龛。', 'Look through the jets towards the stone niche behind them.'],
  10: ['Yuanyingguan', '从平台的宝瓶栏杆向上看，细看主楼顶饰。', 'Look up from the balustrade to the ornaments on the roof.'],
  11: ['Three Gardens', '拉远视野，沿水系辨认三园的岛屿与陆地。', 'Follow the waterways between islands across the three gardens.'],
  12: ['Across the Lotus Pond', '从荷叶间望向九州清晏，拱桥在左岸。', 'Look between the lotus leaves towards Jiuzhou Qingyan and the bridge on the left.'],
  13: ['Painted Gallery', '沿廊柱望去，头顶的彩画一间接一间。', 'Follow the painted beams from bay to bay.'],
  14: ['Stone Arch', '贴近水面，看桥拱与倒影围成的圆。', 'At water level the arch and its reflection form a circle.'],
  15: ['Bronze Crane', '从铜鹤旁抬头，细看檐下的斗拱与匾额。', 'Look past the crane to the brackets and plaque under the eaves.'],
  16: ['Penglai by Boat', '从船头望向码头，两侧石灯标出登岛处。', 'Stone lanterns mark the landing ahead of the bow.'],
  17: ['Zodiac Fountain', '沿水柱回看兽首，比较各生肖的口鼻造型。', 'Follow the jets back to compare the faces of the zodiac animals.'],
  18: ['Fountain Stonework', '越过修剪成形的松枝，细看喷泉后方的石作。', 'Look past the clipped pine to the carved stone behind the fountain.'],
  19: ['Inside the Maze', '降低视线，迷墙遮住了路径，圆亭仍指引方向。', 'The walls hide the path, but the pavilion still marks the centre.'],
  20: ['Old Pine', '从岸边仰望，松枝在院墙上方横向舒展。', 'From the bank, look up at the pine boughs extending over the wall.'],
};

export function startTour(shots, initial, visit) {
  const tour = document.querySelector('#tour');
  const select = tour.querySelector('select');
  const source = tour.querySelector('a');
  const voice = tour.querySelector('#voice');
  const language = tour.querySelector('#lang');
  const gallery = tour.querySelector('#gallery');
  const previous = tour.querySelector('#prev');
  const next = tour.querySelector('#next');
  let current = initial;
  let english = new URLSearchParams(location.search).get('lang') === 'en';
  let reading = false;
  voice.hidden = !window.speechSynthesis || !window.SpeechSynthesisUtterance;

  function update() {
    const label = (shot) => english ? notes[shot.id][0] : shot.name;
    document.documentElement.lang = english ? 'en' : 'zh-CN';
    const title = english ? 'Yuanmingyuan' : '圆明园';
    document.title = `${label(current)} · ${title}`;
    tour.querySelector('summary').textContent = `${title} · ${current.id} / ${shots.length} · ${label(current)}`;
    select.replaceChildren(...shots.map(shot => new Option(`${shot.id} · ${label(shot)}`, shot.id)));
    select.value = current.id;
    select.ariaLabel = english ? 'View' : '选择景点';
    previous.ariaLabel = english ? 'Previous view' : '上一景';
    next.ariaLabel = english ? 'Next view' : '下一景';
    const text = notes[current.id][english ? 2 : 1];
    tour.querySelector('p').textContent = text;
    language.textContent = english ? '中文' : 'English';
    gallery.href = english ? 'gallery.html?lang=en' : 'gallery.html';
    gallery.textContent = english ? 'All views' : '总览';
    source.hidden = !current.ref;
    source.href = `refs/ref${current.id}.png`;
    source.textContent = english ? 'Original artwork ↗' : '查看原画 ↗';
    voice.textContent = english ? (reading ? 'Mute' : 'Narrate') : (reading ? '关闭朗读' : '朗读');
    if (reading) {
      speechSynthesis.cancel();
      const line = new SpeechSynthesisUtterance(`${label(current)}。 ${text}`);
      line.lang = document.documentElement.lang;
      speechSynthesis.speak(line);
    }
  }

  function jump(shot) {
    current = shot;
    visit(shot);
    const url = new URL(location.href);
    url.searchParams.delete('chapter');
    url.searchParams.set('shot', shot.id);
    history.replaceState(null, '', url);
    update();
  }

  previous.onclick = () => jump(shots.at(select.selectedIndex - 1));
  next.onclick = () => jump(shots[(select.selectedIndex + 1) % shots.length]);
  select.onchange = () => jump(shots[select.selectedIndex]);
  language.onclick = () => {
    english = !english;
    const url = new URL(location.href);
    url.searchParams.set('lang', english ? 'en' : 'zh');
    history.replaceState(null, '', url);
    update();
  };
  voice.onclick = () => {
    reading = !reading;
    if (!reading) speechSynthesis.cancel();
    update();
  };
  update();
  tour.hidden = false;
  return jump;
}
