const businessTypes = [
  '-Select One-',
  'Babysitting in Home of Another',
  'Babysitting in Own Home',
  'Farming or Fishing',
  'Improved Rent Prop',
  'Unimproved Rent Prop',
  'Other Income',
]

const optionsOf = (labels) =>
  labels.map((label, index) => `<option value="v${index}">${label}</option>`).join('')

const countries = Array.from({ length: 45 }, (_, index) => `Country ${index + 1}`)

export const FORM_PAGE = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Income form</title></head>
<body style="font-family:sans-serif">
<h1>Income</h1>
<main>
<label for="business">Business Type</label>
<select id="business">${optionsOf(businessTypes)}</select>
<label for="country">Country</label>
<select id="country">${optionsOf(countries)}</select>
<label for="start">Start date</label>
<div id="picker" style="cursor:pointer;padding:4px"><input id="start" value="12/13/2020" /></div>
<div style="cursor:pointer"><input id="medicaid" type="checkbox" checked disabled /><span>Medicaid</span></div>
<div style="cursor:pointer"><input type="radio" name="yes" style="display:none" />Yes, I do</div>
<p id="hint">Enter your gross monthly income before taxes.</p>
<button id="next" type="button">Next</button>
</main>
<script>
  document.getElementById('next').addEventListener('click', () => {
    const error = document.createElement('p')
    error.textContent = 'End date must be after 01/01/2019.'
    document.getElementById('hint').after(error)
  })
</script>
</body>
</html>`
