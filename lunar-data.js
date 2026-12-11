/**
 * 农历数据 · 1980—2050（紧凑编码，含 1979 农历年用于年初衔接）
 *
 * 每年占 6 个 base36 字符：
 *   前 2 位 = 该年正月初一在公历年内的日序（1—366）
 *   后 4 位 = 17 位月序信息：高 4 位为闰月月份（0 = 无闰），
 *             低 13 位依次为正月…十二月的月长，1 = 30 天，0 = 29 天
 *
 * 72 年共 432 字节，原展开式约 2 KB。
 * 正月初一只解决「年首」；每个月是 29 还是 30 天属于天文观测结果，
 * 没有可推导公式，因此必须保留每年 13 位的月长表。
 *
 * 数据来源：isee15/Lunar-Solar-Calendar-Converter (MIT)，原表 1887—2110。
 * 2051 年及以后可按同一格式续写，权威日期对照香港天文台公历农历对照表：
 * https://www.hko.gov.hk/tc/gts/time/conversion.htm
 */
const LUNAR_CN = {
  startYear: 1979,
  endYear: 2050,
  packed: '0s15ne1b03p21001ti0p0tcn18042e0x1vm31f02mi1402p40t167o1c048c1103ou0r0xf31a01ta0z02hi0n0ll61505sa0v1h7p1e028o12048c0s0z8t1b03mk1004z00o0uj91705900w05e20m0evp1402500t1cgr1d00xm1203mi0q10kr19046i0y04gk0n0tre1504a20v1n051e01v813043a0s13yv1b021i10046e0p0s5x1702ms0w04a20m0ek51501v00t160e1c042k1105700q11d218059i0y028k0n0lm21603q20v1zdp1e01ui13042i0s174b1a056y0z059g0o11041704hg0w02560m0ehn1501ti0u1cbb1c042e11047e0q102t1902p00x04ac0n0l2u'
};
