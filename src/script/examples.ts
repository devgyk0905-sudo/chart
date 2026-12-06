/** Example scripts shown in the editor's Examples menu. Written for Kandle; free to copy. */
export interface ScriptExample {
  name: string;
  source: string;
}

const ALL: readonly ScriptExample[] = [
  {
    name: 'Dioni 근사판',
    source: `// Dioni 근사판 — 트레이딩뷰 "Dioni-V6 SD Edition"(소스 비공개)의 화면과 설정을 보고 비슷하게 만든 지표.
// 원본과 같은 계산이라는 보장은 없습니다. 이평선 종류, 추세 색 조건, 신호 조건은 추측입니다.
//@version=5
indicator("Dioni 근사판", overlay=true, max_lines_count=500)

maType = input.string("EMA", "MA 종류 (원본 불명, 추측)", options=["EMA", "SMA", "WMA", "HMA", "RMA"])

len1  = input.int(200, "1st MA period - Dioni", minval=1, group="1st MA")
show1 = input.bool(true, "Show 1st MA", group="1st MA")

len2  = input.int(10, "2nd MA period - Short trend", minval=1, group="2nd MA")
tf2   = input.timeframe("60", "Timeframe for 2nd MA (기본 1시간)", group="2nd MA")
show2 = input.bool(true, "Show 2nd MA", group="2nd MA")

len3  = input.int(50, "3rd MA period - Short trend", minval=1, group="3rd MA")
show3 = input.bool(true, "Show 3rd MA", group="3rd MA")

len4  = input.int(200, "4th MA period", minval=1, group="4th MA")
tf4   = input.timeframe("240", "Timeframe for 4th MA (기본 4시간)", group="4th MA")
show4 = input.bool(false, "Show 4th MA", group="4th MA")

len5  = input.int(200, "5th MA period", minval=1, group="5th MA")
tf5   = input.timeframe("D", "Timeframe for 5th MA (기본 1일)", group="5th MA")
show5 = input.bool(false, "Show 5th MA", group="5th MA")

useChartTf = input.bool(false, "모든 MA를 현재 차트 시간대로 계산", group="공통")
showBg     = input.bool(true, "Show Line background - black line", group="공통")
showSig    = input.bool(true, "Dioni 신호 (▲▼)", group="공통")
showTd     = input.bool(true, "TD Numbers", group="공통")
showSr     = input.bool(true, "Support&Resistance", group="공통")

upColor  = input.color(#00e676, "Uptrend - green")
dnColor  = input.color(#ff5252, "Downtrend - red")
revColor = input.color(#ffeb3b, "Reversing trend - yellow")
bgColor  = input.color(#2a2e39, "Line background")
ma3Color = input.color(#5b6cf0, "3rd MA")

ma(src, len) =>
    maType == "SMA" ? ta.sma(src, len) : maType == "WMA" ? ta.wma(src, len) : maType == "HMA" ? ta.hma(src, len) : maType == "RMA" ? ta.rma(src, len) : ta.ema(src, len)

// Trend colour (추측): rising with price above -> green, falling with price below -> red, otherwise yellow.
trendColor(m) =>
    m > m[1] and close > m ? upColor : m < m[1] and close < m ? dnColor : revColor

m1 = ma(close, len1)
m2 = useChartTf ? ma(close, len2) : request.security(syminfo.tickerid, tf2, ma(close, len2))
m3 = ma(close, len3)
m4 = useChartTf ? ma(close, len4) : request.security(syminfo.tickerid, tf4, ma(close, len4))
m5 = useChartTf ? ma(close, len5) : request.security(syminfo.tickerid, tf5, ma(close, len5))

plot(show1 and showBg ? m1 : na, "1st MA Background", bgColor, 6)
plot(show1 ? m1 : na, "1st MA", trendColor(m1), 2)
plot(show2 ? m2 : na, "2nd MA", trendColor(m2), 1)
plot(show3 and showBg ? m3 : na, "3rd MA Background", bgColor, 5)
plot(show3 ? m3 : na, "3rd MA", ma3Color, 2)
plot(show4 and showBg ? m4 : na, "4th MA Background", bgColor, 6)
plot(show4 ? m4 : na, "4th MA", trendColor(m4), 2)
plot(show5 and showBg ? m5 : na, "5th MA Background", bgColor, 6)
plot(show5 ? m5 : na, "5th MA", trendColor(m5), 2)

// Signals (추측): 1st = the short-trend MA turning, 2nd = price crossing the 3rd MA.
turnUp   = m2 > m2[1] and m2[1] <= m2[2]
turnDown = m2 < m2[1] and m2[1] >= m2[2]
plotshape(showSig and turnUp, "Dioni-1st Long Signal", shape.triangleup, location.belowbar, #4caf50, size=size.small)
plotshape(showSig and turnDown, "Dioni-1st Short Signal", shape.triangledown, location.abovebar, #ff5252, size=size.small)
plotshape(showSig and ta.crossover(close, m3), "Dioni-2nd Long Signal", shape.triangleup, location.belowbar, #3f3f9f, size=size.tiny)
plotshape(showSig and ta.crossunder(close, m3), "Dioni-2nd Short Signal", shape.triangledown, location.abovebar, #c6e04d, size=size.tiny)

// TD Sequential setup: closes above/below the close four bars earlier; 1, 8 and 9 are marked.
var int sellCount = 0
var int buyCount = 0
sellCount := close > close[4] ? (sellCount >= 9 ? 1 : sellCount + 1) : 0
buyCount  := close < close[4] ? (buyCount >= 9 ? 1 : buyCount + 1) : 0
plotshape(showTd and sellCount == 1, "TD Numbers", shape.circle, location.abovebar, #4caf50, text="1", textcolor=#4caf50, size=size.auto)
plotshape(showTd and sellCount == 8, "TD Numbers", shape.circle, location.abovebar, #4caf50, text="8", textcolor=#4caf50, size=size.auto)
plotshape(showTd and sellCount == 9, "TD Numbers", shape.circle, location.abovebar, #4caf50, text="9", textcolor=#4caf50, size=size.auto)
plotshape(showTd and buyCount == 1, "TD Numbers", shape.circle, location.belowbar, #ff5252, text="1", textcolor=#2962ff, size=size.auto)
plotshape(showTd and buyCount == 8, "TD Numbers", shape.circle, location.belowbar, #ff5252, text="8", textcolor=#2962ff, size=size.auto)
plotshape(showTd and buyCount == 9, "TD Numbers", shape.circle, location.belowbar, #ff5252, text="9", textcolor=#2962ff, size=size.auto)

// Support & resistance (TD setup trend): a finished buy setup's highest high is resistance,
// a finished sell setup's lowest low is support. Kept until the next finished setup.
var float resistance = na
var float support = na
if buyCount == 9
    resistance := ta.highest(high, 9)
if sellCount == 9
    support := ta.lowest(low, 9)
plot(showSr ? resistance : na, "Support&Resistance", #ff5252, 2, plot.style_circles)
plot(showSr ? support : na, "Support&Resistance", #00e676, 2, plot.style_circles)
`,
  },
  {
    name: 'Kzx | RSI + Div',
    source: `// Kzx | RSI + Div — K-zax의 원본(Pine v4, MPL 2.0)을 s.candle 스크립트(Pine v5 문법)로 옮긴 것.
// This source code is subject to the terms of the Mozilla Public License 2.0 at https://mozilla.org/MPL/2.0/
// © K-zax
//@version=5
indicator("Kzx | RSI + Div", max_lines_count=500)

// INDICATOR INPUT
rsiLen     = input.int(14, title="RSI Length", minval=1, group="RSI")
show50Line = input.bool(true, "Show 50 line", group="RSI")
showEma    = input.bool(true, "Show EMA", group="EMA")
emaLen     = input.int(7, title="EMA Length", minval=1, group="EMA")

// OVERSELL / OVERBUY LEVEL INPUT
overbuy     = input.float(70, title="Overbuy", minval=0, maxval=100, group="Overbuy - Oversell")
oversell    = input.float(30, title="Oversell", minval=0, maxval=100, group="Overbuy - Oversell")
useFillObOs = input.bool(true, "Fill overbuy / oversell area", group="Overbuy - Oversell")
useBgObOs   = input.bool(true, "Plot background on overbuy / oversell", group="Overbuy - Oversell")

// DIVERGENCE INPUT
priceTopBotSource = input.string("close", options=["High / Low", "close"], title="Price top / bot source", group="Input")
loopback     = input.int(2, minval=1, title="Loopback", group="Divergence")
confirmation = input.int(2, minval=0, title="Confirmation", group="Divergence")
topLimit     = input.float(60, title="Top Detection Limit", minval=0, maxval=100, group="Divergence")
botLimit     = input.float(40, title="Bottom Detection Limit", minval=0, maxval=100, group="Divergence")
maxLoopback  = input.int(50, minval=1, title="Max Divergence Loopback", group="Divergence")
showTopBotDiv = input.bool(true, "Highlight Div Top / Bot", group="Divergence")

// COLOR
rsiLineColor   = input.color(#0b9ebf, title="RSI line")
rsi50LineColor = input.color(color.gray, title="RSI 50 line")
emaLineColor   = input.color(color.gray, title="EMA line")
obOsLineColor  = input.color(color.gray, title="Overbuy / oversell line")
fillObColor    = input.color(#2caa83, title="Fill overbuy")
fillOsColor    = input.color(#cc141e, title="Fill oversell")
bgObColor      = input.color(#2caa83, title="Background overbuy")
bgOsColor      = input.color(#cc141e, title="Background oversell")
divLineColor   = input.color(color.yellow, title="Divergence line")
topColor       = input.color(#2caa83, title="Divergence top")
botColor       = input.color(#cc141e, title="Divergence bot")

// INDICATOR
_rsi = ta.rsi(close, rsiLen)
_ema = ta.ema(_rsi, emaLen)

hline(overbuy, title="Overbuy dot line", color=obOsLineColor, linestyle=hline.style_dotted)
hline(oversell, title="Oversell dot line", color=obOsLineColor, linestyle=hline.style_dotted)
hline(50, title="50 dot line", color=color.new(rsi50LineColor, show50Line ? 0 : 100), linestyle=hline.style_dotted)

rsiPlot   = plot(_rsi, "RSI", rsiLineColor)
upperLine = plot(overbuy, "Overbuy", color.new(color.black, 100))
lowerLine = plot(oversell, "Oversell", color.new(color.black, 100))
fill(rsiPlot, upperLine, color=useFillObOs and _rsi > overbuy ? color.new(fillObColor, 50) : na)
fill(rsiPlot, lowerLine, color=useFillObOs and _rsi < oversell ? color.new(fillOsColor, 50) : na)

bgcolor(useBgObOs and _rsi > overbuy ? color.new(bgObColor, 70) : na, title="Overbuy bg color")
bgcolor(useBgObOs and _rsi < oversell ? color.new(bgOsColor, 70) : na, title="Oversell bg color")

plot(_ema, "EMA", color.new(emaLineColor, showEma ? 0 : 100))

// TOP / BOT FINDER
current = nz(_rsi[confirmation])

isTop = true
isBot = true
for i = 0 to (loopback + confirmation)
    if _rsi[i] > current or current < 50
        isTop := false
    if _rsi[i] < current or current > 50
        isBot := false

// IS TOP
var float top1 = 0.0
var float top2 = 0.0
var float top3 = 0.0
var float priceTop1 = 0.0
var float priceTop2 = 0.0
var float priceTop3 = 0.0
var int top1Time = 0
var int top2Time = 0
var int top3Time = 0
var int masterTopTime = 0
var int top1BarIndex = 0
var int top2BarIndex = 0
var int top3BarIndex = 0
var int masterTopBarIndex = 0
var float masterTopRsiValue = 0.0
var float masterTopPriceValue = 0.0

if isTop
    top3 := top2
    top2 := top1
    top1 := current
    priceTop3 := priceTop2
    priceTop2 := priceTop1
    priceTop1 := priceTopBotSource == "close" ? close[confirmation] : high[confirmation]
    top3Time := top2Time
    top2Time := top1Time
    top1Time := time[confirmation]
    top3BarIndex := top2BarIndex
    top2BarIndex := top1BarIndex
    top1BarIndex := bar_index - confirmation

isMasterTop = top3 < top2 and top2 > top1 and top2 > overbuy

if isMasterTop
    masterTopTime := top2Time
    masterTopBarIndex := top2BarIndex
    masterTopRsiValue := top2
    masterTopPriceValue := priceTop2

if top1BarIndex - masterTopBarIndex > maxLoopback
    masterTopTime := 0
    masterTopBarIndex := 0
    masterTopRsiValue := 0.0
    masterTopPriceValue := 0.0

isBearDiv = isTop and not isMasterTop and top1 > topLimit and top1 < masterTopRsiValue and priceTop1 > masterTopPriceValue and top1BarIndex - masterTopBarIndex <= maxLoopback

if isBearDiv
    line.new(x1=masterTopTime, y1=masterTopRsiValue, x2=top1Time, y2=top1, color=divLineColor, xloc=xloc.bar_time, style=line.style_solid, width=1)

plotshape(isBearDiv and showTopBotDiv ? current + 10 : na, style=shape.diamond, location=location.absolute, color=topColor, offset=-confirmation, size=size.tiny, title="Div top")

// IS BOT
var float bot1 = 0.0
var float bot2 = 0.0
var float bot3 = 0.0
var float priceBot1 = 0.0
var float priceBot2 = 0.0
var float priceBot3 = 0.0
var int bot1Time = 0
var int bot2Time = 0
var int bot3Time = 0
var int masterBotTime = 0
var int bot1BarIndex = 0
var int bot2BarIndex = 0
var int bot3BarIndex = 0
var int masterBotBarIndex = 0
var float masterBotRsiValue = 0.0
var float masterBotPriceValue = 0.0

if isBot
    bot3 := bot2
    bot2 := bot1
    bot1 := current
    priceBot3 := priceBot2
    priceBot2 := priceBot1
    priceBot1 := priceTopBotSource == "close" ? close[confirmation] : low[confirmation]
    bot3Time := bot2Time
    bot2Time := bot1Time
    bot1Time := time[confirmation]
    bot3BarIndex := bot2BarIndex
    bot2BarIndex := bot1BarIndex
    bot1BarIndex := bar_index - confirmation

isMasterBot = bot3 > bot2 and bot2 < bot1 and bot2 < oversell

if isMasterBot
    masterBotTime := bot2Time
    masterBotBarIndex := bot2BarIndex
    masterBotRsiValue := bot2
    masterBotPriceValue := priceBot2

if bot1BarIndex - masterBotBarIndex > maxLoopback
    masterBotTime := 0
    masterBotBarIndex := 0
    masterBotRsiValue := 0.0
    masterBotPriceValue := 0.0

isBullDiv = isBot and not isMasterBot and bot1 < botLimit and bot1 > masterBotRsiValue and priceBot1 < masterBotPriceValue and bot1BarIndex - masterBotBarIndex <= maxLoopback

if isBullDiv
    line.new(x1=masterBotTime, y1=masterBotRsiValue, x2=bot1Time, y2=bot1, color=divLineColor, xloc=xloc.bar_time, style=line.style_solid, width=1)

plotshape(isBullDiv and showTopBotDiv ? current - 10 : na, style=shape.diamond, location=location.absolute, color=botColor, offset=-confirmation, size=size.tiny, title="Div bot")
`,
  },
  {
    name: '레이디 5중 EMA (20/50/100/200/365)',
    source: `//@version=6
indicator("레이디 5중 EMA (20/50/100/200/365)", overlay=true)

ema20  = ta.ema(close, 20)
ema50  = ta.ema(close, 50)
ema100 = ta.ema(close, 100)
ema200 = ta.ema(close, 200)
sma365 = ta.sma(close, 365)  // ← EMA → SMA 변경

plot(ema20,  title="20 EMA",  color=color.red,    linewidth=2)
plot(ema50,  title="50 EMA",  color=color.orange, linewidth=2)
plot(ema100, title="100 EMA", color=color.aqua,   linewidth=2)
plot(ema200, title="200 EMA", color=color.purple, linewidth=2)
plot(sma365, title="365 SMA", color=color.white,  linewidth=2)
`,
  },
  {
    name: 'RSI Divergence Indicator',
    source: `//@version=6
indicator(title="RSI Divergence Indicator", format=format.price, timeframe="", timeframe_gaps=true)
len = input.int(title="RSI Period", minval=1, defval=14)
src = input(title="RSI Source", defval=close)
lbR = input(title="Pivot Lookback Right", defval=5, display = display.none)
lbL = input(title="Pivot Lookback Left", defval=5, display = display.none)
rangeUpper = input(title="Max of Lookback Range", defval=60, display = display.none)
rangeLower = input(title="Min of Lookback Range", defval=5, display = display.none)
plotBull = input(title="Plot Bullish", defval=true, display = display.none)
plotHiddenBull = input(title="Plot Hidden Bullish", defval=false, display = display.none)
plotBear = input(title="Plot Bearish", defval=true, display = display.none)
plotHiddenBear = input(title="Plot Hidden Bearish", defval=false, display = display.none)
bearColor = color.red
bullColor = color.green
hiddenBullColor = color.new(color.green, 80)
hiddenBearColor = color.new(color.red, 80)
textColor = color.white
noneColor = color.new(color.white, 100)
osc = ta.rsi(src, len)

plot(osc, title="RSI", linewidth=2, color=#2962FF)
hline(50, title="Middle Line", color=#787B86, linestyle=hline.style_dotted)
obLevel = hline(70, title="Overbought", color=#787B86, linestyle=hline.style_dotted)
osLevel = hline(30, title="Oversold", color=#787B86, linestyle=hline.style_dotted)
fill(obLevel, osLevel, title="Background", color=color.rgb(33, 150, 243, 90))

plFound = na(ta.pivotlow(osc, lbL, lbR)) ? false : true
phFound = na(ta.pivothigh(osc, lbL, lbR)) ? false : true
_inRange(cond) =>
	bars = ta.barssince(cond == true)
	rangeLower <= bars and bars <= rangeUpper

//------------------------------------------------------------------------------
// Regular Bullish
// Osc: Higher Low
inRangePl = _inRange(plFound[1])
oscHL = osc[lbR] > ta.valuewhen(plFound, osc[lbR], 1) and inRangePl

// Price: Lower Low

priceLL = low[lbR] < ta.valuewhen(plFound, low[lbR], 1)
bullCondAlert = priceLL and oscHL and plFound
bullCond = plotBull and bullCondAlert

plot(
     plFound ? osc[lbR] : na,
     offset=-lbR,
     title="Regular Bullish",
     linewidth=2,
     color=(bullCond ? bullColor : noneColor),
	 display = display.pane,
	 editable = plotBull
     )

plotshape(
	 bullCond ? osc[lbR] : na,
	 offset=-lbR,
	 title="Regular Bullish Label",
	 text=" Bull ",
	 style=shape.labelup,
	 location=location.absolute,
	 color=bullColor,
	 textcolor=textColor,
	 editable = plotBull
	 )

//------------------------------------------------------------------------------
// Hidden Bullish
// Osc: Lower Low

oscLL = osc[lbR] < ta.valuewhen(plFound, osc[lbR], 1) and inRangePl

// Price: Higher Low

priceHL = low[lbR] > ta.valuewhen(plFound, low[lbR], 1)
hiddenBullCondAlert = priceHL and oscLL and plFound
hiddenBullCond = plotHiddenBull and hiddenBullCondAlert

plot(
	 plFound ? osc[lbR] : na,
	 offset=-lbR,
	 title="Hidden Bullish",
	 linewidth=2,
	 color=(hiddenBullCond ? hiddenBullColor : noneColor),
	 display = display.pane,
	 editable = plotHiddenBull
	 )

plotshape(
	 hiddenBullCond ? osc[lbR] : na,
	 offset=-lbR,
	 title="Hidden Bullish Label",
	 text=" H Bull ",
	 style=shape.labelup,
	 location=location.absolute,
	 color=bullColor,
	 textcolor=textColor,
	 editable = plotHiddenBull
	 )

//------------------------------------------------------------------------------
// Regular Bearish
// Osc: Lower High
inRangePh = _inRange(phFound[1])
oscLH = osc[lbR] < ta.valuewhen(phFound, osc[lbR], 1) and inRangePh

// Price: Higher High

priceHH = high[lbR] > ta.valuewhen(phFound, high[lbR], 1)

bearCondAlert = priceHH and oscLH and phFound
bearCond = plotBear and bearCondAlert

plot(
	 phFound ? osc[lbR] : na,
	 offset=-lbR,
	 title="Regular Bearish",
	 linewidth=2,
	 color=(bearCond ? bearColor : noneColor),
	 display = display.pane,
	 editable = plotBear
	 )

plotshape(
	 bearCond ? osc[lbR] : na,
	 offset=-lbR,
	 title="Regular Bearish Label",
	 text=" Bear ",
	 style=shape.labeldown,
	 location=location.absolute,
	 color=bearColor,
	 textcolor=textColor,
	 editable = plotBear
	 )

//------------------------------------------------------------------------------
// Hidden Bearish
// Osc: Higher High

oscHH = osc[lbR] > ta.valuewhen(phFound, osc[lbR], 1) and inRangePh

// Price: Lower High

priceLH = high[lbR] < ta.valuewhen(phFound, high[lbR], 1)

hiddenBearCondAlert = priceLH and oscHH and phFound
hiddenBearCond = plotHiddenBear and hiddenBearCondAlert

plot(
	 phFound ? osc[lbR] : na,
	 offset=-lbR,
	 title="Hidden Bearish",
	 linewidth=2,
	 color=(hiddenBearCond ? hiddenBearColor : noneColor),
	 display = display.pane,
	 editable = plotHiddenBear
	 )

plotshape(
	 hiddenBearCond ? osc[lbR] : na,
	 offset=-lbR,
	 title="Hidden Bearish Label",
	 text=" H Bear ",
	 style=shape.labeldown,
	 location=location.absolute,
	 color=bearColor,
	 textcolor=textColor,
	 editable = plotHiddenBear
	 )

alertcondition(bullCondAlert, title='Regular Bullish Divergence', message="Found a new Regular Bullish Divergence, \`Pivot Lookback Right\` number of bars to the left of the current bar")
alertcondition(hiddenBullCondAlert, title='Hidden Bullish Divergence', message='Found a new Hidden Bullish Divergence, \`Pivot Lookback Right\` number of bars to the left of the current bar')
alertcondition(bearCondAlert, title='Regular Bearish Divergence', message='Found a new Regular Bearish Divergence, \`Pivot Lookback Right\` number of bars to the left of the current bar')
alertcondition(hiddenBearCondAlert, title='Hidden Bearish Divergence', message='Found a new Hidden Bearish Divergence, \`Pivot Lookback Right\` number of bars to the left of the current bar')`,
  },
  {
    name: 'Moving average cross',
    source: `//@version=5
indicator("MA Cross", overlay = true)
fastLen = input.int(9, "Fast length", minval = 1)
slowLen = input.int(21, "Slow length", minval = 1)

fast = ta.sma(close, fastLen)
slow = ta.sma(close, slowLen)

plot(fast, "Fast", color.orange, 2)
plot(slow, "Slow", color.blue, 2)
plotshape(ta.crossover(fast, slow), "Cross up", shape.triangleup, location.belowbar, color.green, size = size.small)
plotshape(ta.crossunder(fast, slow), "Cross down", shape.triangledown, location.abovebar, color.red, size = size.small)
`,
  },
  {
    name: 'RSI with bands',
    source: `//@version=5
indicator("RSI Bands", shorttitle = "RSI")
len = input.int(14, "Length", minval = 1)
src = input.source(close, "Source")
upper = input.int(70, "Overbought")
lower = input.int(30, "Oversold")

r = ta.rsi(src, len)
lineColor = r > upper ? color.red : r < lower ? color.green : color.purple

plot(r, "RSI", lineColor, 2)
top = hline(upper, "Overbought", color.gray, hline.style_dashed)
bottom = hline(lower, "Oversold", color.gray, hline.style_dashed)
hline(50, "Middle", color.new(color.gray, 60), hline.style_dotted)
fill(top, bottom, color.new(color.purple, 92))
`,
  },
  {
    name: 'MACD',
    source: `//@version=5
indicator("MACD Histogram", shorttitle = "MACD")
fastLen = input.int(12, "Fast length")
slowLen = input.int(26, "Slow length")
signalLen = input.int(9, "Signal length")

[macdLine, signalLine, hist] = ta.macd(close, fastLen, slowLen, signalLen)

// Brighter bars while the histogram grows, faded while it shrinks.
growing = hist > nz(hist[1])
histColor = hist >= 0 ? (growing ? color.teal : color.new(color.teal, 55)) : (growing ? color.new(color.red, 55) : color.red)

plot(hist, "Histogram", histColor, style = plot.style_columns)
plot(macdLine, "MACD", color.blue, 2)
plot(signalLine, "Signal", color.orange, 2)
hline(0, "Zero", color.gray)
`,
  },
  {
    name: 'Bollinger Bands',
    source: `//@version=5
indicator("Bollinger Bands", shorttitle = "BB", overlay = true)
len = input.int(20, "Length", minval = 1)
mult = input.float(2.0, "Deviations", minval = 0.1, step = 0.1)

[basis, upper, lower] = ta.bb(close, len, mult)

plot(basis, "Basis", color.orange)
pUpper = plot(upper, "Upper", color.blue)
pLower = plot(lower, "Lower", color.blue)
fill(pUpper, pLower, color.new(color.blue, 92))
`,
  },
  {
    name: 'Supertrend',
    source: `//@version=5
indicator("Supertrend Lines", shorttitle = "ST", overlay = true)
factor = input.float(3.0, "Factor", minval = 0.1, step = 0.1)
atrLen = input.int(10, "ATR length", minval = 1)

[line, dir] = ta.supertrend(factor, atrLen)
upTrend = dir < 0

plot(upTrend ? line : na, "Up trend", color.green, 2, plot.style_linebr)
plot(upTrend ? na : line, "Down trend", color.red, 2, plot.style_linebr)
plotshape(upTrend and dir[1] > 0, "Turned up", shape.labelup, location.belowbar, color.green, text = "Up", textcolor = color.green)
plotshape(not upTrend and dir[1] < 0, "Turned down", shape.labeldown, location.abovebar, color.red, text = "Down", textcolor = color.red)
`,
  },
  {
    name: 'VWAP bands',
    source: `//@version=5
indicator("VWAP Bands", overlay = true)
mult = input.float(1.0, "Band width (std dev)", minval = 0.1, step = 0.5)

// Restart the average at the start of every UTC day.
[vwapLine, upper, lower] = ta.vwap(hlc3, timeframe.change("D"), mult)

plot(vwapLine, "VWAP", color.purple, 2, plot.style_linebr)
pUpper = plot(upper, "Upper", color.new(color.purple, 50), style = plot.style_linebr)
pLower = plot(lower, "Lower", color.new(color.purple, 50), style = plot.style_linebr)
fill(pUpper, pLower, color.new(color.purple, 94))
`,
  },
  {
    name: 'Stochastic',
    source: `//@version=5
indicator("Stochastic Oscillator", shorttitle = "Stoch")
kLen = input.int(14, "%K length", minval = 1)
kSmooth = input.int(3, "%K smoothing", minval = 1)
dLen = input.int(3, "%D length", minval = 1)

k = ta.sma(ta.stoch(close, high, low, kLen), kSmooth)
d = ta.sma(k, dLen)

plot(k, "%K", color.blue)
plot(d, "%D", color.orange)
h1 = hline(80, "Upper", color.gray, hline.style_dashed)
h2 = hline(20, "Lower", color.gray, hline.style_dashed)
fill(h1, h2, color.new(color.blue, 94))
`,
  },
  {
    name: 'ATR trailing stop',
    source: `//@version=5
indicator("ATR Trailing Stop", overlay = true)
len = input.int(14, "ATR length", minval = 1)
mult = input.float(3.0, "ATR multiplier", minval = 0.1, step = 0.5)

loss = mult * ta.atr(len)
var float stop = na
prev = nz(stop, close)

// The stop only moves in the direction of the trend, and flips when price crosses it.
stop := if close > prev and close[1] > prev
    math.max(prev, close - loss)
else if close < prev and close[1] < prev
    math.min(prev, close + loss)
else if close > prev
    close - loss
else
    close + loss

isLong = close > stop
plot(stop, "Stop", isLong ? color.green : color.red, 2, plot.style_stepline)
plotshape(isLong and not isLong[1], "Long", shape.circle, location.belowbar, color.green, size = size.tiny)
plotshape(not isLong and isLong[1], "Short", shape.circle, location.abovebar, color.red, size = size.tiny)
`,
  },
  {
    name: 'Donchian breakout',
    source: `//@version=5
indicator("Donchian Breakout", overlay = true)
len = input.int(20, "Length", minval = 1)

// Channel of the previous bars, so the current bar can break out of it.
upper = ta.highest(high, len)[1]
lower = ta.lowest(low, len)[1]
middle = (upper + lower) / 2

pUpper = plot(upper, "Upper", color.teal)
pLower = plot(lower, "Lower", color.teal)
plot(middle, "Middle", color.new(color.teal, 50))
fill(pUpper, pLower, color.new(color.teal, 94))
plotshape(close > upper, "Breakout", shape.triangleup, location.belowbar, color.green, size = size.tiny)
plotshape(close < lower, "Breakdown", shape.triangledown, location.abovebar, color.red, size = size.tiny)
`,
  },
  {
    name: 'Volume spikes',
    source: `//@version=5
indicator("Volume Spikes", format = format.volume)
len = input.int(20, "Average length", minval = 1)
mult = input.float(2.0, "Spike multiple", minval = 1, step = 0.1)

avg = ta.sma(volume, len)
spike = volume > avg * mult
barColor = spike ? color.orange : close >= open ? color.new(color.teal, 40) : color.new(color.red, 40)

plot(volume, "Volume", barColor, style = plot.style_columns)
plot(avg, "Average", color.blue)
bgcolor(spike ? color.new(color.orange, 88) : na)
`,
  },
  {
    name: 'Daily EMA trend filter',
    source: `//@version=5
indicator("Daily EMA Trend", overlay = true)
dailyLen = input.int(20, "Daily EMA length", minval = 1)
chartLen = input.int(21, "Chart EMA length", minval = 1)

// The daily EMA only changes once a day has closed, so history shows what was known then.
dailyEma = request.security(syminfo.tickerid, "D", ta.ema(close, dailyLen))
chartEma = ta.ema(close, chartLen)
trendUp = close > dailyEma and chartEma > dailyEma
trendDown = close < dailyEma and chartEma < dailyEma

plot(dailyEma, "Daily EMA", color.orange, 2, plot.style_stepline)
plot(chartEma, "Chart EMA", color.blue, 1)
bgcolor(trendUp ? color.new(color.green, 92) : trendDown ? color.new(color.red, 92) : na)
`,
  },
  {
    name: 'EMA cross strategy',
    source: `//@version=5
strategy("EMA Cross Strategy", shorttitle = "EMA Cross", overlay = true, initial_capital = 10000, default_qty_type = strategy.percent_of_equity, default_qty_value = 100, commission_type = strategy.commission.percent, commission_value = 0.05)
fastLen = input.int(12, "Fast EMA", minval = 1)
slowLen = input.int(26, "Slow EMA", minval = 1)

fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)

// Always in the market: a cross up goes long, a cross down reverses to short.
// Orders fill at the open of the next bar.
if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long)
if ta.crossunder(fast, slow)
    strategy.entry("Short", strategy.short)

plot(fast, "Fast", color.orange, 2)
plot(slow, "Slow", color.blue, 2)
`,
  },
  {
    name: 'RSI mean reversion strategy',
    source: `//@version=5
strategy("RSI Mean Reversion", shorttitle = "RSI MR", overlay = true, initial_capital = 10000, default_qty_type = strategy.percent_of_equity, default_qty_value = 50, commission_value = 0.05)
len = input.int(14, "RSI length", minval = 2)
oversold = input.int(30, "Buy when RSI crosses up")
overbought = input.int(70, "Sell when RSI crosses up")
stopPct = input.float(3.0, "Stop loss %", minval = 0.1, step = 0.5)
targetPct = input.float(4.0, "Take profit %", minval = 0.1, step = 0.5)

r = ta.rsi(close, len)

if ta.crossover(r, oversold) and strategy.position_size == 0
    strategy.entry("Long", strategy.long)
    // Stop and target in ticks from the fill price, placed together with the entry.
    ticksPerPct = close / 100 / syminfo.mintick
    strategy.exit("Exit", "Long", profit = targetPct * ticksPerPct, loss = stopPct * ticksPerPct, comment_profit = "Target", comment_loss = "Stop")
if ta.crossover(r, overbought)
    strategy.close("Long", comment = "RSI high")

inTrade = strategy.position_size > 0
plot(inTrade ? strategy.position_avg_price * (1 + targetPct / 100) : na, "Target", color.green, 1, plot.style_linebr)
plot(inTrade ? strategy.position_avg_price * (1 - stopPct / 100) : na, "Stop", color.red, 1, plot.style_linebr)
`,
  },
  {
    name: 'Donchian breakout strategy',
    source: `//@version=5
strategy("Donchian Breakout Strategy", shorttitle = "Breakout", overlay = true, initial_capital = 10000, default_qty_type = strategy.percent_of_equity, default_qty_value = 100, commission_value = 0.05, slippage = 2)
entryLen = input.int(20, "Entry channel", minval = 1)
exitLen = input.int(10, "Exit channel", minval = 1)

upper = ta.highest(high, entryLen)
lower = ta.lowest(low, entryLen)
exitLow = ta.lowest(low, exitLen)
exitHigh = ta.highest(high, exitLen)

// Stop orders just outside the channel fill on the breakout bar itself.
if strategy.position_size <= 0
    strategy.entry("Long", strategy.long, stop = upper + syminfo.mintick)
if strategy.position_size >= 0
    strategy.entry("Short", strategy.short, stop = lower - syminfo.mintick)
// Exit on a break of the shorter channel in the other direction.
strategy.exit("Long exit", "Long", stop = exitLow - syminfo.mintick)
strategy.exit("Short exit", "Short", stop = exitHigh + syminfo.mintick)

plot(upper, "Upper", color.teal)
plot(lower, "Lower", color.teal)
pos = strategy.position_size
plot(pos > 0 ? exitLow : pos < 0 ? exitHigh : na, "Exit level", color.orange, 1, plot.style_linebr)
`,
  },
  {
    name: 'Range breakout bracket strategy',
    source: `//@version=5
strategy("Range Breakout Bracket", shorttitle = "Bracket", overlay = true, initial_capital = 10000, default_qty_type = strategy.percent_of_equity, default_qty_value = 50, commission_value = 0.05)
len = input.int(24, "Range length", minval = 2)
rr = input.float(2.0, "Target / risk", minval = 0.5, step = 0.5)
maxDd = input.float(20, "Stop trading after a drawdown of (%)", minval = 0.1)

// Close everything and stop for good once equity falls this far below its peak.
strategy.risk.max_drawdown(maxDd, strategy.percent_of_equity)

top = ta.highest(high, len)
bottom = ta.lowest(low, len)
mid = (top + bottom) / 2

// While flat: a buy stop above the range and a sell stop below it, in one order group.
// The first one to fill cancels the other. Each gets a stop at the middle of the range
// and a target rr times that distance away.
if strategy.position_size == 0 and not na(top)
    strategy.entry("Long", strategy.long, stop = top + syminfo.mintick, oca_name = "Bracket", oca_type = strategy.oca.cancel)
    strategy.entry("Short", strategy.short, stop = bottom - syminfo.mintick, oca_name = "Bracket", oca_type = strategy.oca.cancel)
    strategy.exit("Long exit", "Long", stop = mid, limit = top + (top - mid) * rr)
    strategy.exit("Short exit", "Short", stop = mid, limit = bottom - (mid - bottom) * rr)

flat = strategy.position_size == 0
plot(flat ? top : na, "Buy stop", color.green, 1, plot.style_linebr)
plot(flat ? bottom : na, "Sell stop", color.red, 1, plot.style_linebr)
plot(mid, "Middle", color.gray)
`,
  },
];

/** What a new, empty script starts with. */
export const NEW_SCRIPT = `//@version=5
indicator("My script", overlay = true)
len = input.int(20, "Length", minval = 1)

plot(ta.ema(close, len), "EMA", color.blue, 2)
`;

/**
 * The owner's own scripts (Dioni approximation, Kzx). They are not examples: they are put once
 * into 내 스크립트 (see seedPersonalScripts) and kept there.
 */
export const PERSONAL: readonly ScriptExample[] = ALL.filter((x) => x.name === 'Dioni 근사판' || x.name === 'Kzx | RSI + Div');
export const EXAMPLES: readonly ScriptExample[] = ALL.filter((x) => !PERSONAL.includes(x));
