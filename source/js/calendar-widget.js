/**
 * 日历侧边栏小组件
 * 使用 lunar-javascript 库获取农历、节日等信息
 * 侧栏只展示国内常用节假日（法定假期 + 传统节日 + 常见纪念日），不展示节气和零散纪念日；
 * 全部公历/农历节日与节气见万年历页面 /calendar/。
 */
(function () {
    'use strict';

    const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

    // 侧栏允许展示的国内常用节日（含法定假期名，避免 HolidayUtil 无下一年数据时漏掉）
    const COMMON_FESTIVALS = new Set([
        '元旦节', '春节', '清明节', '劳动节', '端午节', '中秋节', '国庆节', '国庆中秋',
        '除夕', '元宵节', '腊八节', '龙头节', '七夕节', '重阳节',
        '妇女节', '植树节', '青年节', '儿童节', '建党节', '建军节', '教师节',
        '母亲节', '父亲节'
    ]);

    class CalendarWidget {
        constructor() {
            this.container = document.getElementById('calendar-aside-container');
        }

        init() {
            if (!this.container) return;
            this.render();
        }

        getLunarInfo(date) {
            if (typeof Solar === 'undefined') return null;
            try {
                const solar = Solar.fromDate(date);
                const lunar = solar.getLunar();
                return {
                    lunarStr: `${lunar.getMonthInChinese()}${lunar.getDayInChinese()}`,
                    festivals: [...(lunar.getFestivals() || []), ...(solar.getFestivals() || [])]
                };
            } catch (e) {
                return null;
            }
        }

        getDayOfYear(date) {
            const start = new Date(date.getFullYear(), 0, 0);
            return Math.ceil((date - start) / 86400000);
        }

        getWeekOfYear(date) {
            const start = new Date(date.getFullYear(), 0, 1);
            return Math.ceil(((date - start) / 86400000 + start.getDay() + 1) / 7);
        }

        getUpcomingHolidays(today) {
            const holidays = [];
            const seen = new Set();

            for (let i = 1; i <= 365; i++) {
                const futureDate = new Date(today);
                futureDate.setDate(today.getDate() + i);

                const info = this.getLunarInfo(futureDate);
                if (!info) continue;

                // 法定节假日（含调休安排）
                const holiday = typeof HolidayUtil !== 'undefined'
                    ? HolidayUtil.getHoliday(futureDate.getFullYear(), futureDate.getMonth() + 1, futureDate.getDate())
                    : null;
                if (holiday && !seen.has(holiday.getName())) {
                    seen.add(holiday.getName());
                    holidays.push({ name: holiday.getName(), diff: i });
                }

                // 仅展示国内常用农历/公历节日，不展示节气和零散纪念日
                info.festivals.forEach(f => {
                    if (COMMON_FESTIVALS.has(f) && !seen.has(f)) {
                        seen.add(f);
                        holidays.push({ name: f, diff: i });
                    }
                });
            }

            return holidays.sort((a, b) => a.diff - b.diff).slice(0, 5);
        }

        render() {
            const now = new Date();
            const info = this.getLunarInfo(now);

            // 仅展示国内常用节假日（法定节假日 / 常用农历节日 / 常用公历节日）
            const todayHoliday = typeof HolidayUtil !== 'undefined'
                ? HolidayUtil.getHoliday(now.getFullYear(), now.getMonth() + 1, now.getDate())
                : null;
            const holidayDesc = todayHoliday?.getName()
                || info?.festivals?.find(f => COMMON_FESTIVALS.has(f))
                || '';

            const upcoming = this.getUpcomingHolidays(now);

            this.container.innerHTML = `
                <div class="date-card">
                    <div class="date-ymd">
                        <span class="date-year">${now.getFullYear()}年</span>
                        <span class="date-month">${now.getMonth() + 1}月</span>
                        <span class="date-day-num">${now.getDate()}日</span>
                        <span class="date-weekday">${WEEKDAYS[now.getDay()]}</span>
                    </div>
                    <div class="date-lunar">${info?.lunarStr || ''}</div>
                    <div class="date-day-info">第${this.getDayOfYear(now)}天 · 第${this.getWeekOfYear(now)}周</div>
                    ${holidayDesc ? `<div class="date-holiday">${holidayDesc}</div>` : ''}
                </div>
                <div class="holiday-list">
                    ${upcoming.map(h => `
                        <div class="holiday-item">
                            <span class="holiday-name">${h.name}</span>
                            <span class="holiday-info"><span class="holiday-days-remaining"><span class="holiday-num">${h.diff}</span>天后</span></span>
                        </div>
                    `).join('')}
                </div>
            `;
        }
    }

    const initWidget = () => new CalendarWidget().init();
    typeof btf?.addGlobalFn === 'function' && btf.addGlobalFn('pjaxComplete', initWidget, 'calendarWidget');
    initWidget();
})();
