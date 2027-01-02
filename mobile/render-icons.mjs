// Render the launcher, splash foreground, themed icon and repository artwork from one path.
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const path =
  'M15 87C-2 14 61 30 85 11Q91 47 81 61Q80 64 76 64H61Q53 64 53 72V82Q53 88 45 87Q26 85 16 90C28 63 53 57 70 34C49 52 24 56 15 87ZM56 86V73Q56 67 62 67H78Z'
const res = 'android/app/src/main/res'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  async function draw(size, radius, scale = 1) {
    return Buffer.from(
      await page.evaluate(
        async ({ size, radius, path, scale }) => {
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = size
          const ctx = canvas.getContext('2d')
          ctx.scale(size / 100, size / 100)
          if (radius !== null) {
            ctx.fillStyle = '#103B30'
            ctx.beginPath()
            ctx.roundRect(0, 0, 100, 100, radius)
            ctx.fill()
          }
          ctx.translate(50, 50)
          ctx.scale(scale, scale)
          ctx.translate(-50, -50)
          ctx.fillStyle = '#F5F1E8'
          ctx.fill(new Path2D(path))
          return canvas.toDataURL().split(',')[1]
        },
        { size, radius, path, scale }
      ),
      'base64'
    )
  }
  for (const [density, size] of Object.entries({
    mdpi: 48,
    hdpi: 72,
    xhdpi: 96,
    xxhdpi: 144,
    xxxhdpi: 192
  })) {
    const base = res + '/mipmap-' + density + '/ic_launcher'
    writeFileSync(base + '.png', await draw(size, 23, 0.9))
    writeFileSync(base + '_round.png', await draw(size, 50, 0.8))
  }
  writeFileSync(res + '/drawable-xxxhdpi/interleaf.png', await draw(432, null, 0.53))
  writeFileSync(
    res + '/drawable/interleaf_monochrome.xml',
    `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="100" android:viewportHeight="100">
    <group android:pivotX="50" android:pivotY="50" android:scaleX="0.53" android:scaleY="0.53">
        <path android:fillColor="#FFFFFFFF" android:pathData="${path}"/>
    </group>
</vector>
`
  )
  writeFileSync('public/interleaf.png', await draw(192, 23, 0.9))
  writeFileSync('../docs/brand/interleaf.png', await draw(1024, 23, 0.9))
} finally {
  await browser.close()
}
