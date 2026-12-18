/**
 * 中国大陆官方节假日与调休工作日数据（2023—2026）
 * 依据国务院办公厅各年度部分节假日安排通知整理。
 * 日期范围为实际放假日期；周末仍由通用周末规则处理。
 */
const WORKDAY_CN = (() => {
  const holidayRanges = {
    2023: [['01-01','01-02'],['01-21','01-27'],['04-05','04-05'],['04-29','05-03'],['06-22','06-24'],['09-29','10-06']],
    2024: [['01-01','01-01'],['02-10','02-17'],['04-04','04-06'],['05-01','05-05'],['06-10','06-10'],['09-15','09-17'],['10-01','10-07']],
    2025: [['01-01','01-01'],['01-28','02-04'],['04-04','04-06'],['05-01','05-05'],['05-31','06-02'],['10-01','10-08']],
    2026: [['01-01','01-03'],['02-15','02-23'],['04-04','04-06'],['05-01','05-05'],['06-19','06-21'],['09-25','09-27'],['10-01','10-07']]
  };
  const workdays = {
    2023: ['2023-01-28','2023-01-29','2023-04-23','2023-05-06','2023-06-25','2023-10-07','2023-10-08'],
    2024: ['2024-02-04','2024-02-18','2024-04-07','2024-04-28','2024-05-11','2024-09-14','2024-09-29','2024-10-12'],
    2025: ['2025-01-26','2025-02-08','2025-04-27','2025-09-28','2025-10-11'],
    2026: ['2026-01-04','2026-02-14','2026-02-28','2026-05-09','2026-09-20','2026-10-10']
  };
  const holidays = {};
  for (const [year, ranges] of Object.entries(holidayRanges)) {
    const set = new Set();
    for (const [from, to] of ranges) {
      const start = new Date(`${year}-${from}T12:00:00`);
      const end = new Date(`${year}-${to}T12:00:00`);
      for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const y = d.getFullYear(), m = String(d.getMonth()+1).padStart(2,'0'), day = String(d.getDate()).padStart(2,'0');
        set.add(`${y}-${m}-${day}`);
      }
    }
    holidays[year] = set;
  }
  const workdaySets = Object.fromEntries(Object.entries(workdays).map(([year, dates]) => [year, new Set(dates)]));
  return {
    holidays, workdays: workdaySets,
    isHoliday: (date) => holidays[Number(date.slice(0,4))]?.has(date) || false,
    isWorkday: (date) => workdaySets[Number(date.slice(0,4))]?.has(date) || false
  };
})();
