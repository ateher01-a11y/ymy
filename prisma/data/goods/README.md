# Tree of goods

Sections → groups → goods of the catalog, in 10 languages, with HS 2022 codes. Loaded into `Category` on deploy by `prisma/goods-tree.ts` when any file here changes.

- `# slug|icon|ru|en|zh|de|es|it|fr|tr|ar|pt`: a section. An existing section needs only `# slug|icon`.
- `## ru|en|zh|de|es|it|fr|tr|ar|pt`: a group. `## ru` alone continues a group from an earlier file.
- `hs[,hs…]|unit|ru|en|zh|de|es|it|fr|tr|ar|pt`: goods. The first HS code is the main one; an empty unit means tonnes.
- `chains.txt`: what a product is made from, by the Russian names.

Nothing is deleted when a line disappears (products and tenders may use the category): move them first, then delete by hand.
Renaming the Russian name changes the slug and creates a new category, so rename the other languages freely but the Russian one with care.

The list was checked against the headings of the Harmonized System 2022 (UN) and the UN BEC classification of raw materials and intermediate goods.
Left out on purpose: weapons, nuclear materials, industrial explosives, coins, works of art and antiques.
