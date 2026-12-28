const scenarios = [
  ['Import', 'a new catalog', 'the original SKU on every line'],
  ['Inventory', 'a warehouse transfer', 'the count that was actually received'],
  ['Orders', 'a partial shipment', 'the tracking URL and the carrier name'],
  ['Returns', 'a return with two labels', 'the label that the customer used'],
  ['Pricing', 'a discount that expires at midnight', 'the price charged at checkout'],
  ['Invoices', 'a revised invoice', 'the number of the document it replaced'],
  ['Payments', 'a second payment attempt', 'the reference on the successful charge'],
  ['Refunds', 'a refund in a different currency', 'the exchange rate at settlement'],
  ['Shipping', 'a new delivery address', 'the address printed on the label'],
  ['Pickup', 'a pickup with a time window', 'the local time at the store'],
  ['Subscriptions', 'an annual renewal', 'the next billing date'],
  ['Credits', 'an expiring balance', 'the amount available after the purchase'],
  ['Taxes', 'an order that crosses state lines', 'the jurisdiction that set the rate'],
  ['Receipts', 'a receipt sent by email', 'the address of the recipient'],
  ['Bundles', 'a set of three items', 'the child SKUs in their original order'],
  ['Variants', 'an item in two sizes', 'the variant selected at checkout'],
  ['Customers', 'a customer who changed their name', 'the name printed on the invoice'],
  ['Stores', 'a store that moved', 'the branch where the order was placed'],
  ['Shipping zones', 'an island delivery', 'the postal code used for the shipping quote'],
  ['Promotions', 'a cart with two offers', 'the discount attached to each item'],
  ['Gift cards', 'a split payment', 'the last four digits of the card'],
  ['Disputes', 'a chargeback', 'the date the bank confirmed its decision'],
  ['Adjustments', 'a rounding error', 'the difference in minor currency units'],
  ['Cancellations', 'a canceled backorder', 'the reason selected by the customer'],
] as const

const notes = scenarios.map(([name, example, expected], index) => {
  const key = name.toLowerCase().replaceAll(' ', '-')
  return [
    `### ${index + 1}. ${name}`,
    `The sample file covers ${example}. Compare it with \`fixtures/${key}.csv\` before accepting the new output. The first page should show ${expected}.`,
    [
      `- Run \`bun test ${key}\` with the default locale and again with the timezone set to UTC.`,
      '- Reopen the exported file in the preview. Check the header, the last record, and the count below the table.',
      `- ${index % 3 === 0 ? 'Still open: add a row with an empty note and a comma in the item description.' : 'Passed on both fixtures. The column order matches the last release.'}`,
    ].join('\n'),
  ].join('\n\n')
})

export const contextSummary = [
  '**Request and constraints**',
  'Fix the missing rows in the order export. Keep the CSV column names and the current sort order so the warehouse can use the same import script.',
  [
    '- Start with the failing test in `export-orders.spec.ts`.',
    '- Cover partial shipments and returns. Do not change the invoice template.',
    '- Compare the result with the [sample export](https://example.com/orders.csv).',
  ].join('\n'),
  '## What changed',
  'The last page was skipped when the cursor landed on a group of items with the same timestamp. The query now sorts by both timestamp and order ID.',
  '```ts\nconst orderBy = [{ createdAt: "asc" }, { id: "asc" }]\n```',
  '## Verification notes',
  ...notes,
  '## Next steps',
  'Finish the open cases above, run `bun test` in the export package, and attach a small sample to the review. The change is still local.',
  'The latest messages from this range, kept word for word:',
  'Atlas: The row counts match. Should I include the sample with special characters?',
  'Operator: Yes. Keep **priority** and [pending] exactly as typed.\nUse the file name `orders_for_review.csv`.',
].join('\n\n')
