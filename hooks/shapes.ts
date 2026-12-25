/** 圓角長條和圓環。終端機不能畫 SVG，那裡用 Box 代替（見 pane.tsx）。 */

/** 中性灰，亮底暗底都看得到；拿來畫軌道和不需要分類的長條。 */
export const GRAY = '#8e8e93'
export const ACCENT = '#338ced'

const WIDTH = 600

/**
 * 進場動畫：平順減速、不回彈，只播一次。
 * 靜態的樣子就是最後的樣子，所以不支援動畫、或使用者要求減少動態時，直接就是完成圖。
 */
const enter = (frames: string): string =>
  `<style>@media (prefers-reduced-motion:no-preference){.in{animation:in .5s cubic-bezier(.2,.8,.2,1) backwards}}@keyframes in{from{${frames}}}</style>`

export type Part = { share: number; color: string }

/** 一段長條；left、right 是那一端要不要做成半圓。 */
const segment = (x: number, width: number, height: number, left: boolean, right: boolean) => {
  const round = Math.min(height / 2, width / 2)
  const [l, r] = [left ? round : 0, right ? round : 0]
  const cap = (radius: number) => (radius > 0 ? `A${radius} ${height / 2} 0 0 1 ` : 'L')
  const at = (n: number) => n.toFixed(1)

  return `M${at(x + l)} 0H${at(x + width - r)}${cap(r)}${at(x + width - r)} ${height}H${at(x + l)}${cap(l)}${at(x + l)} 0Z`
}

/**
 * 一條圓角長條。parts 是各段佔整條的比例（0 到 1），加起來不到 1 的部分露出淡淡的軌道。
 * 不給寬高：介面會把它縮到剛好放滿那一欄。
 */
export const capsule = (parts: readonly Part[], height: number): string => {
  const shown = parts.filter(part => part.share > 0.004)
  const last = shown.length - 1
  let x = 0
  const drawn = shown.map(({ share, color }, index) => {
    const from = x
    x += share * WIDTH
    // 段與段之間留一點縫；最後一段再短也看得到一個圓點。
    const width = index < last ? share * WIDTH - 3 : Math.max(height, share * WIDTH)
    const start = Math.min(from, WIDTH - width)

    return `<path d="${segment(start, width, height, index === 0, index === last)}" fill="${color}"/>`
  })

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" preserveAspectRatio="none">`,
    `<path d="${segment(0, WIDTH, height, true, true)}" fill="${GRAY}" fill-opacity="0.18"/>`,
    ...drawn,
    '</svg>',
  ].join('')
}

/** 每天一根的長條圖，最後一根（今天）用強調色。 */
export const columns = (values: readonly number[], height: number, isEntering: boolean): string => {
  const most = Math.max(...values, Number.MIN_VALUE)
  const slot = WIDTH / values.length
  const width = slot * 0.62
  const bars = values.map((value, index) => {
    const tall = value > 0 ? Math.max(8, (value / most) * height) : 4
    const x = index * slot + (slot - width) / 2
    const color = index === values.length - 1 ? ACCENT : GRAY

    return `<rect class="in" style="transform-box:fill-box;transform-origin:bottom;animation-delay:${index * 20}ms" x="${x.toFixed(1)}" y="${(height - tall).toFixed(1)}" width="${width.toFixed(1)}" height="${tall.toFixed(1)}" rx="4" fill="${color}"${value > 0 ? '' : ' fill-opacity="0.25"'}/>`
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}">${isEntering ? enter('transform:scaleY(0)') : ''}${bars.join('')}</svg>`
}

/**
 * 一圈就是一週的額度；share 是用掉的比例（0 到 1）。
 * elapsed 是這一週過了多少，畫成一個刻度：弧線超過刻度，就是用得比時間快。
 */
export const ring = (
  share: number,
  size: number,
  color: string,
  { elapsed, isEntering = false }: { elapsed?: number; isEntering?: boolean } = {},
): string => {
  const stroke = size * 0.14
  const radius = (size - stroke) / 2
  const around = 2 * Math.PI * radius
  const used = Math.min(1, Math.max(0, share)) * around
  const circle = `cx="${size / 2}" cy="${size / 2}" r="${radius.toFixed(2)}" fill="none" stroke-width="${stroke.toFixed(2)}"`

  // 刻度以 0.5% 為一格，圖才不會每次重畫都不一樣。
  const angle = ((Math.round((elapsed ?? 0) * 200) / 200) * 360 - 90) * (Math.PI / 180)
  const tick = (r: number) =>
    `${(size / 2 + r * Math.cos(angle)).toFixed(2)} ${(size / 2 + r * Math.sin(angle)).toFixed(2)}`

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    `<circle ${circle} stroke="${color}" stroke-opacity="0.2"/>`,
    isEntering ? enter(`stroke-dasharray:0.1 ${around.toFixed(2)}`) : '',
    share > 0
      ? `<circle class="in" ${circle} stroke="${color}" stroke-linecap="round" stroke-dasharray="${Math.max(0.1, used).toFixed(2)} ${around.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`
      : '',
    elapsed === undefined
      ? ''
      : `<path d="M${tick(radius - stroke / 2 - 1)}L${tick(radius + stroke / 2 + 1)}" stroke="${GRAY}" stroke-width="3" stroke-linecap="round"/>`,
    '</svg>',
  ].join('')
}

/** 進場時畫過的圖：靜止的樣子對到會動的那一張。 */
const played = new Map<string, string>()
let playedAt = 0

/**
 * 只在剛打開時播一次的進場動畫。
 * 播完以後，內容沒變就繼續用同一張圖：app 只要看到圖變了就整張換掉，換的那一瞬間高度是 0，
 * 面板會突然變短，正在往下滑的人就被拉回上面。
 * @param enteredAt 什麼時候打開這一頁的；換頁就重新開始記。
 */
export const playOnce = (
  enteredAt: number,
  isEntering: boolean,
  draw: (isEntering: boolean) => string,
): string => {
  if (enteredAt !== playedAt) {
    played.clear()
    playedAt = enteredAt
  }

  const still = draw(false)

  if (!isEntering) {
    return played.get(still) ?? still
  }

  const moving = draw(true)
  played.set(still, moving)

  return moving
}

/** 橫條用的寬度：比面板寬就會自動縮成整欄寬。 */
export const FULL = 1200

/**
 * 圖外面的框要多高（行）、多寬（欄）。
 * Claude 在做事時，app 每次更新都會先把圖從舊畫面抽走、再放進新畫面。抽走的瞬間圖沒有高度，
 * 上方的內容變矮，捲動位置就被往上推；而捲動又會引起更新，於是一路滑回頂端。框撐住高度就不會。
 * 所以框一定要比圖高：一行最少 17 像素，拿它來換算只會多出一點點空白。
 */
export const rowsFor = (pixels: number): number => Math.ceil((pixels / 17) * 100) / 100
export const columnsFor = (pixels: number): number => Math.ceil((pixels / 7) * 10) / 10

/** 整欄寬的圖的框。一欄的寬大約是一行高的 0.37 到 0.4 倍，抓 0.42 才一定夠高。 */
export const roomFor = (columns: number, ratio: number): number =>
  Math.ceil((columns + 1) * 0.42 * ratio * 10) / 10
