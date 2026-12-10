/**
 * DeepKamal master material list (from printed Unit of Measurement sheets).
 * Row: [sku, category, name, unit, rate, gst, description, colorName?, colorHex?]
 * Rates default 0 — set in Materials / PO as needed. GST 0 or 18 only.
 */
function row(sku, category, name, unit, rate = 0, gst = 18, description = '') {
  return [sku, category, name, unit, rate, gst, description || null, null, null];
}

let n = 0;
const seq = (p) => `${p}-${String(++n).padStart(3, '0')}`;

const catalog = [];

// —— PIPE ——
[
  ['Precision pipe 20mm LMS', 'Pcs'],
  ['Pipe 25mm LMS', 'Pcs'],
  ['25mm cupler', 'Pcs'],
  ['20mm Cupler', 'Pcs'],
  ['3 Way junction normal 20mm', 'Pcs'],
  ['4 Way junction normal 20mm', 'Pcs'],
  ['20 mm pipe MMS', 'Pcs'],
  ['20 mm pipe HMS', 'Pcs'],
  ['25 mm pipe mms', 'Pcs'],
  ['4 way jantion 20mm deeep', 'Pcs'],
  ['fan box 20 mm with strud', 'Pcs'],
  ['fan box 20 mm without strud', 'Pcs'],
  ['fan box 25 mm with strud', 'Pcs'],
  ['fan box 25 mm without strud', 'Pcs'],
  ['2 way normal 20 mm', 'Pcs'],
  ['3 way normal 20 mm', 'Pcs'],
  ['4 way normal 20 mm', 'Pcs'],
  ['SOL ONE 1/2 TIN', 'Pcs'],
  ['CUPLUR 25 MM', 'Pcs'],
  ['BAND SADA 25 MM', 'Pcs'],
  ['spring 25 mm ka', 'Pcs'],
  ['spring 20 mm ka', 'Pcs'],
  ['pipe 25 mm LMS', 'Mtr'],
  ['flaxible pipe 3/4"', 'Mtr'],
  ['flaxible pipe 1"', 'Mtr'],
  ['flaxible pipe 1 1/2"', 'Mtr'],
  ['flaxible pipe 1/2"', 'Mtr'],
  ['1/2" ka slu pipe', 'Mtr'],
  ['3/4" ka slu pipe', 'Mtr'],
  ['1" ka slu pipe', 'Mtr'],
  ['20 mm slue pipe', 'Mtr'],
  ['25 mm slue pipe', 'Mtr'],
  ['12 mm slue pipe', 'Mtr'],
  ['BALACK JAPAN 1 LITAR TIN', 'Ltr'],
  ['colour 1 litar tin', 'Ltr']
].forEach(([name, unit]) => catalog.push(row(seq('DK-PP'), 'PIPE', name, unit)));

n = 0;
// —— TOOLS ——
[
  ['10" pakad tapariya', 'Pcs'],
  ['10" SCREWDRIVER 1 2in 1', 'Pcs'],
  ['TESTER', 'Pcs'],
  ['sitl tar pati wala 5 mitar ka', 'Pcs'],
  ['sitl tar pati wala 10 mitar ka', 'Pcs'],
  ['sitl tar pati wala 15 mitar ka', 'Pcs'],
  ['sitl tar pati wala 20 mitar ka', 'Pcs'],
  ['sitl tar pati wala 25 mitar ka', 'Pcs'],
  ['round wala stil tar 18 g ka', 'Kg'],
  ['round wala stil tar 20 g ka', 'Kg']
].forEach(([name, unit]) => catalog.push(row(seq('DK-TL'), 'TOOLS', name, unit)));

n = 0;
// —— CUTAN ITEM ——
[
  ['25 x 8 screw wood', 'Dozen'],
  ['35 x 8 screw wood', 'Dozen'],
  ['50 x 8 screw wood', 'Dozen'],
  ['60 x 8 screw wood', 'Dozen'],
  ['75 x 8 screw wood', 'Dozen'],
  ['13 x 6 pop screw', 'Dozen'],
  ['19 x 6 pop screw', 'Dozen'],
  ['25 x 6 pop screw', 'Dozen'],
  ['38 x 6 pop screw', 'Dozen'],
  ['45 x 6 pop screw', 'Dozen'],
  ['50 x 6 pop screw', 'Dozen'],
  ['60 x 6 pop screw', 'Dozen'],
  ['75 x 6 pop screw', 'Dozen'],
  ['pvc raval plag 35 x 8', 'Dozen'],
  ['pvc raval plag 25 x 8', 'Dozen'],
  ['g l sedal 1" ka', 'Dozen'],
  ['g l sedal 3/4" ka', 'Dozen'],
  ['g l sedal 1/2" ka', 'Dozen']
].forEach(([name, unit]) => catalog.push(row(seq('DK-CT'), 'CUTAN ITEM', name, unit)));

n = 0;
// —— BOX ——
[
  '1& 2 model metal box council',
  '3 model metal box council',
  '4 model metal box council',
  '6 model metal box council',
  '8 model metal box sq council',
  '8 model metal box H council',
  '12 model metal box council',
  '18 model metal box council',
  '1 & 2 model PVC BOX council',
  '3 model PVC BOX council',
  '4 model PVC BOX council',
  '6 model PVC BOX council',
  '8 model PVC BOX sq council',
  '8 model PVC BOX H council',
  '12 model PVC BOX council',
  '18 model PVC BOX council',
  '3 model PVC BOX OPEN BOX',
  '4 model PVC BOX OPEN BOX',
  '6 model PVC BOX OPEN BOX',
  '8 model PVC BOX OPEN BOX',
  '8 model PVC BOX OPEN BOX H',
  'round plate 4 "',
  'round plate 6 "( fan plat )'
].forEach((name) => catalog.push(row(seq('DK-BX'), 'BOX', name, 'Pcs')));

n = 0;
// —— SWITCH ——
[
  'Angle Holder',
  'betan Holder',
  'cilling roas',
  'switch 6 amp',
  'soket 6 amp',
  'switch 16 amp indicator',
  'socket 16 * 6 amp',
  'regulator 2 model',
  'tel socket',
  't.v soket',
  '8 MODEL PLAT H',
  '6 MODEL PLATE',
  '4 MODEL PLATE',
  '3 MODEL PLATE',
  '2 MODEL PLATE',
  '1 MODEL PLATE',
  '8 MODAL PLAT sq',
  'REGULATOR 2 MODEL',
  '16 AMP SOCKET',
  '16 AMP SWITCH INDICATOR',
  '32 AMP MCB DP modular',
  'ball puss 1 model',
  '2 way switch',
  'USB SOCKET'
].forEach((name) => catalog.push(row(seq('DK-SW'), 'SWITCH', name, 'Pcs')));

n = 0;
// —— SWITCH GAIR ——
[
  '25 amp sp mcb',
  '32 amp sp mcb',
  '16 amp sp mcb',
  '16 amp 4 Pole mcb',
  '25 amp 2 pole mcb',
  'C 16 amp 4 pole mcb',
  '63 amp elcb 4 pole',
  '63 amp mcb 4 pole',
  '40 AMP 4 POLE MCB',
  '40 AMP 2 POLE MCB',
  '40 amp 4 poLE elcb 100 ma',
  '25 amp 4 pole elcb + mcb 100',
  '40 amp 4 pole mcb + elcb 100',
  '125 AMP 4 POLL BAS BAR',
  '125 AMP 4 POLL MAINSWITCH',
  '125 AMP CHANG OVAR',
  '150 amo change over 4 pole',
  '150 AMP 3 PHASS (4 PALTE)',
  '150 AMP MAINSWITCH',
  '100 amp men swich 3 pass',
  '6 way mcb box double door',
  '8 way mcb box double door',
  '6 way mcb box single door',
  '8 way mcb box single door',
  '2 way mcb enclosure box',
  '3 way mcb enclosure box',
  '4 way mcb enclosure box',
  '6 way mcb enclosure box',
  '4 WAY TPN WITH TV TEL',
  '4 way TPN + TV TEL',
  '12 WAY SPN MCB BOX Open',
  '8 Way mcb box SPN double door',
  '12 Way mcb box SPN double door',
  '16 Way mcb box SPN double door',
  '4 way mcb box wotar proof',
  '2 way mcb box wotar proof'
].forEach((name) => catalog.push(row(seq('DK-SG'), 'SWITCH GAIR', name, 'Pcs')));

n = 0;
// —— wire ——
[
  ['1.5 mm wire 50 mitar', 'Mtr'],
  ['1.5 mm wire 90 mitar', 'Mtr'],
  ['1.5 mm wire 180 mitar', 'Mtr'],
  ['1.5 mm wire 300 mitar', 'Mtr'],
  ['2.5 mm wire 50 mitar', 'Mtr'],
  ['2.5 mm wire 90 mitar', 'Mtr'],
  ['2.5 mm wire 180 mitar', 'Mtr'],
  ['2.5 mm wire 300 mitar', 'Mtr'],
  ['4 mm wire 50 mitar', 'Mtr'],
  ['4 mm wire 90 mitar', 'Mtr'],
  ['4 mm wire 200 mitar', 'Mtr'],
  ['6 mm wire 50 mitar', 'Mtr'],
  ['6 mm wire 90 mitar', 'Mtr'],
  ['6 mm wire 200 mitar', 'Mtr'],
  ['10 mm wire 50 mitar', 'Mtr'],
  ['10 mm wire 90 mitar', 'Mtr'],
  ['10 mm wire 200 mitar', 'Mtr'],
  ['16 mm wire 50 mitar', 'Mtr'],
  ['16 mm wire 90 mitar', 'Mtr'],
  ['16 mm wire 200 mitar', 'Mtr'],
  ['t.v wire RG6', 'Mtr'],
  ['cat -6 wire (data) in mitar', 'Mtr'],
  ['cat -6 wire 100', 'Mtr'],
  ['cat -6 wire 305', 'Mtr'],
  ['fibar wire (jio)', 'Mtr'],
  ['2 PER TEL WIRE 500 MITAR CO', 'Mtr'],
  ['4 MM 4 COE FLEXIBAL WIRE', 'Mtr'],
  ['camera wire 4+1', 'Mtr'],
  ['6mm 4 cor armad cable', 'Mtr'],
  ['motar wire catpa wal 2.5 mm', 'Mtr'],
  ['4 mm 4 cor armad cable', 'Mtr'],
  ['1.5 mm 3 coe flaxible wire', 'Mtr'],
  ['2.5 mm 3 coe flaxible wire', 'Mtr'],
  ['4 mm 3 coe flaxible wire', 'Mtr'],
  ['6 mm 3 coe flaxible wire', 'Mtr'],
  ['2 cor 1.5 mm armad cable', 'Mtr'],
  ['4 cor 1.5 mm armad cable', 'Mtr'],
  ['3 cor 1.5 mm armad cable', 'Mtr']
].forEach(([name, unit]) => catalog.push(row(seq('DK-WR'), 'wire', name, unit)));

n = 0;
// —— Hardware / glands / earthing ——
[
  ['cable gland 10 mm', 'Pcs'],
  ['cable gland 12 mm', 'Pcs'],
  ['cable gland 16 mm', 'Pcs'],
  ['cable gland 18 mm', 'Pcs'],
  ['cable gland 25 mm', 'Pcs'],
  ['cable gland 35 mm', 'Pcs'],
  ['cable gland 50 mm', 'Pcs'],
  ['cable gland 60 mm', 'Pcs'],
  ['cable gland 75 mm', 'Pcs'],
  ['g i earthing 25mm x 3 mm', 'Kg']
].forEach(([name, unit]) => catalog.push(row(seq('DK-HW'), 'HARDWARE', name, unit)));

module.exports = catalog;
module.exports.CATALOG_VERSION = 'printed-uom-v1';
