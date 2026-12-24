import { makeEpub } from '../tests/helpers/epub.ts'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
mkdirSync('public/samples', { recursive: true })
const stories = [
  [
    'North of June',
    'The ferry left us at a post painted white. There was no road, only a narrow strip of grass worn smooth by the feet of people going home.',
    'My father had drawn a map on the back of the ticket. At the bend, he wrote, look for the blue house. The bend came and went. Every house was blue.',
    'I tried the smallest one. A woman in a yellow apron looked at my map and turned it over. “You’re a day early,” she said. Then she put another plate on the table.'
  ],
  [
    'The Last Orchard',
    'On the morning we sold the orchard, a pear fell into the open boot of the car. My brother said it was coming with us.',
    'We kept it on the windowsill of our new flat until the whole kitchen smelled of August. Then we ate it with a spoon and saved the seeds.',
    'Years later, when the landlord asked who had planted the tree that was lifting the pavement, we both said the same thing. “It was here when we arrived.”'
  ],
  [
    'Low Tide',
    'Every evening the sea gave back one thing. A green bottle. A shoe with a silver buckle. Once, an entire piano stool.',
    'I kept a ledger in the hut by the steps. In the second column I wrote the name of whoever came to claim the thing. The third column, for a forwarding address, stayed empty.',
    'This morning I found my old front door lying on the sand. I stood there for an hour, turning the key in my pocket.'
  ]
]
stories.forEach(([title, ...parts], i) =>
  writeFileSync(
    'public/samples/' + i + '.epub',
    makeEpub({
      title,
      author: 'Interleaf',
      chapters: parts.map((p, j) => '<h2>' + (j + 1) + '</h2><p>' + p + '</p>')
    })
  )
)
mkdirSync('shared', { recursive: true })
for (const name of ['epubContent.ts', 'foliate.ts'])
  copyFileSync('../src/renderer/src/lib/' + name, 'shared/' + name)
