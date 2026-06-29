﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿/**
 * 分类数据定义
 * 系统支持的收入和支出分类列表
 * income: 收入分类，包括工资、奖金、绩效、补助、红包等
 * expense: 支出分类，包括餐饮、交通、购物、娱乐、房租水电等
 */
const categories = {
    income: ['工资', '奖金', '绩效', '补助', '红包', '其他'],
    expense: ['干饭', '买菜', '小甜水', '零食', '交通', '通讯', '购物', '娱乐', '医疗', '教育', '房租', '水电', '相亲', '汽车加油', '生活', '其他']
};

/**
 * 备注与分类的绑定关系存储
 * 从localStorage读取，若不存在则初始化为空对象
 * 结构: { remarkText: [category1, category2, ...] }
 */
let remarkCategoryBindings = JSON.parse(localStorage.getItem('remark_category_bindings') || '{}');

/**
 * 当前选中的分类筛选条件
 * 空字符串表示显示全部分类，非空则只显示指定分类
 */
let currentCategoryFilter = '';

/**
 * 本地存储键名常量
 * STORAGE_KEY: 账单记录存储键
 * MONTH_STORAGE_KEY: 当前年月存储键
 */
const STORAGE_KEY = 'expense_records';
const MONTH_STORAGE_KEY = 'current_month';

/**
 * 全局状态变量
 * currentYear: 当前选中的年份（默认当前系统年份）
 * currentMonth: 当前选中的月份（默认当前系统月份，范围1-12）
 * dataCache: 数据缓存对象，用于存储已计算的统计数据
 * pieChart: 饼图实例（支出分类占比）
 * monthTrendChart: 月度趋势图实例（每日收支）
 * yearTrendChart: 年度趋势图实例（每月收支）
 */
let currentYear = new Date().getFullYear();
let currentMonth = new Date().getMonth() + 1;
let dataCache = {};
let pieChart = null;
let monthTrendChart = null;
let yearTrendChart = null;

/**
 * 备注历史记录相关变量
 * remarkHistory: 备注历史数组，包含使用频率和最后使用时间
 * MAX_REMARK_HISTORY: 历史记录最大容量限制（20条）
 * VISIBLE_REMARK_COUNT: 界面上可见的历史记录数量（10条）
 */
let remarkHistory = JSON.parse(localStorage.getItem('remark_history') || '[]');
const MAX_REMARK_HISTORY = 20;          // 总容量上限
const VISIBLE_REMARK_COUNT = 10;        // 可视区域容量

/**
 * 数据迁移函数：将旧格式的备注历史转换为新格式
 * 旧格式1: ['备注1', '备注2', ...] - 纯字符串数组
 * 旧格式2: [{text: '备注1'}, ...] - 简单对象数组
 * 新格式: [{text: '备注', count: 1, lastUsed: timestamp}] - 包含使用频率和时间
 */
function migrateRemarkHistory() {
    let needsMigration = false;
    
    // 检查是否为旧格式（字符串数组）
    if (remarkHistory.length > 0 && typeof remarkHistory[0] === 'string') {
        remarkHistory = remarkHistory.map(text => ({
            text: text,           // 备注内容
            count: 1,            // 使用次数，初始化为1
            lastUsed: Date.now()  // 最后使用时间
        }));
        needsMigration = true;
    }
    
    // 如果进行了迁移，保存更新后的数据
    if (needsMigration) {
        saveRemarkHistory();
    }
}

/**
 * 保存备注与分类的绑定关系到localStorage
 */
function saveRemarkCategoryBindings() {
    localStorage.setItem('remark_category_bindings', JSON.stringify(remarkCategoryBindings));
}

/**
 * 获取指定分类下的所有备注
 * @param {string} category - 分类名称
 * @returns {string[]} - 该分类下的备注列表（按使用频率排序）
 */
function getRemarksByCategory(category) {
    // 如果没有指定分类，返回所有备注
    if (!category) {
        return remarkHistory.map(item => item.text);
    }
    
    const remarks = [];
    // 遍历绑定关系，找到该分类下的所有备注
    for (const [remarkText, categories] of Object.entries(remarkCategoryBindings)) {
        if (categories.includes(category)) {
            remarks.push(remarkText);
        }
    }
    
    // 如果没有绑定关系，返回空数组
    if (remarks.length === 0) {
        return [];
    }
    
    // 按使用频率降序排序
    const sortedRemarks = remarks.sort((a, b) => {
        const itemA = remarkHistory.find(item => item.text === a);
        const itemB = remarkHistory.find(item => item.text === b);
        const countA = itemA ? itemA.count : 0;
        const countB = itemB ? itemB.count : 0;
        return countB - countA;
    });
    
    return sortedRemarks;
}

/**
 * 获取指定备注关联的所有分类
 * @param {string} remarkText - 备注内容
 * @returns {string[]} - 关联的分类列表
 */
function getCategoriesByRemark(remarkText) {
    return remarkCategoryBindings[remarkText] || [];
}

/**
 * 绑定备注到指定分类
 * @param {string} remarkText - 备注内容
 * @param {string} category - 分类名称
 */
function bindRemarkToCategory(remarkText, category) {
    // 如果该备注还没有绑定记录，初始化一个空数组
    if (!remarkCategoryBindings[remarkText]) {
        remarkCategoryBindings[remarkText] = [];
    }
    
    // 如果该分类还未绑定，添加绑定关系
    if (!remarkCategoryBindings[remarkText].includes(category)) {
        remarkCategoryBindings[remarkText].push(category);
        saveRemarkCategoryBindings();
    }
}

/**
 * 解除备注与指定分类的绑定关系
 * @param {string} remarkText - 备注内容
 * @param {string} category - 要解除绑定的分类
 */
function unbindRemarkFromCategory(remarkText, category) {
    if (remarkCategoryBindings[remarkText]) {
        // 过滤掉要解除的分类
        remarkCategoryBindings[remarkText] = remarkCategoryBindings[remarkText].filter(c => c !== category);
        // 如果该备注没有绑定任何分类了，删除该绑定记录
        if (remarkCategoryBindings[remarkText].length === 0) {
            delete remarkCategoryBindings[remarkText];
        }
        saveRemarkCategoryBindings();
    }
}

/**
 * 解绑备注的所有分类绑定
 * @param {string} remarkText - 备注内容
 */
function unbindRemarkFromAllCategories(remarkText) {
    delete remarkCategoryBindings[remarkText];
    saveRemarkCategoryBindings();
}

/**
 * 账目详情页面分页状态变量
 * detailsPage: 当前页码（从1开始）
 * detailsPageSize: 每页显示的记录数（默认10条）
 * filteredRecords: 经过筛选和排序后的记录列表
 * sortField: 排序字段（date/amount/type/category）
 * sortOrder: 排序顺序（asc升序/desc降序）
 */
let detailsPage = 1;
let detailsPageSize = 10;
let filteredRecords = [];
let sortField = 'date';
let sortOrder = 'desc';

/**
 * 账本选择器状态变量
 * selectedYearBook: 当前选中的年账本（null表示未选择）
 * selectedMonthBook: 当前选中的月账本（{year, month}格式，null表示未选择）
 */
let selectedYearBook = null;
let selectedMonthBook = null;

/**
 * 初始化侧边栏下拉菜单
 * 调用initLedgerMenu初始化账本菜单
 */
function initSidebarDropdown() {
    initLedgerMenu();
}

/**
 * 初始化账本菜单
 * 动态生成侧边栏的账本选择菜单，只显示包含有效账单记录的月份
 */
function initLedgerMenu() {
    const ledgerMenu = document.getElementById('ledger-menu');
    const ledgers = getLedgers();      // 获取所有账本数据
    const records = getRecords();      // 获取所有账单记录
    
    // 过滤出有实际账单记录的年份和月份（避免显示空账本）
    const filteredLedgers = {};
    
    // 遍历所有年份账本
    Object.keys(ledgers).forEach(yearStr => {
        const year = parseInt(yearStr);
        const yearLedger = ledgers[year];
        const validMonths = {};
        
        // 遍历该年份下的所有月份账本
        Object.keys(yearLedger.months).forEach(monthStr => {
            const month = parseInt(monthStr);
            
            // 检查该年月是否有账单记录
            const hasRecords = records.some(record => 
                record.year === year && record.month === month
            );
            
            // 只有有记录的月份才保留
            if (hasRecords) {
                validMonths[month] = yearLedger.months[month];
            }
        });
        
        // 如果该年份下还有有效月份，保留该年账本
        if (Object.keys(validMonths).length > 0) {
            filteredLedgers[year] = {
                ...yearLedger,
                months: validMonths
            };
        }
    });
    
    // 将年份转换为数字数组，并按降序排序（最新的年份在最上面）
    const years = Object.keys(filteredLedgers).map(Number).sort((a, b) => b - a);
    
    // 清空菜单内容
    ledgerMenu.innerHTML = '';
    
    // 如果没有任何账本，显示提示信息
    if (years.length === 0) {
        ledgerMenu.innerHTML = '<span class="menu-item" style="color: rgba(255,255,255,0.5); cursor: default;">暂无账本</span>';
        return;
    }
    
    // 遍历每个年份，生成菜单结构
    years.forEach(year => {
        const yearItem = document.createElement('div');
        yearItem.className = 'year-item';
        
        // 创建年份标题
        const yearTitle = document.createElement('span');
        yearTitle.className = 'year-title';
        yearTitle.textContent = year + '年';
        
        // 如果该年份被选中，添加激活样式
        if (selectedYearBook === year) {
            yearTitle.classList.add('active');
        }
        
        // 创建月份列表容器（默认收起）
        const monthList = document.createElement('div');
        monthList.className = 'month-list';
        
        // 获取该年份下的所有有效月份，去重并按升序排序
        const months = [...new Set(Object.keys(filteredLedgers[year].months).map(Number))].sort((a, b) => a - b);
        
        // 遍历每个月份，生成月份选项
        months.forEach(month => {
            const monthItem = document.createElement('span');
            monthItem.className = 'month-item';
            monthItem.textContent = month + '月';
            monthItem.dataset.year = year;      // 存储年份数据
            monthItem.dataset.month = month;    // 存储月份数据
            
            // 如果该月份被选中，添加激活样式
            if (selectedMonthBook && selectedMonthBook.year === year && selectedMonthBook.month === month) {
                monthItem.classList.add('active');
            }
            
            // 添加点击事件：选择该月份账本
            monthItem.addEventListener('click', function(e) {
                e.stopPropagation();  // 阻止事件冒泡
                selectMonthBook(year, month);
            });
            
            monthList.appendChild(monthItem);
        });
        
        // 添加年份标题点击事件：展开/收起月份列表
        yearTitle.addEventListener('click', function(e) {
            e.stopPropagation();
            // 先关闭所有其他年份的月份列表
            document.querySelectorAll('.month-list').forEach(list => {
                if (list !== monthList) {
                    list.classList.remove('active');
                }
            });
            // 切换当前年份的月份列表状态
            monthList.classList.toggle('active');
        });
        
        yearItem.appendChild(yearTitle);
        yearItem.appendChild(monthList);
        ledgerMenu.appendChild(yearItem);
    });
}

/**
 * 选择年账本
 * @param {number} year - 要选择的年份
 */
function selectYearBook(year) {
    selectedYearBook = year;       // 设置选中的年账本
    selectedMonthBook = null;      // 清除选中的月账本
    
    initLedgerMenu();              // 重新初始化账本菜单
    
    // 更新界面显示
    document.getElementById('current-bookmark').textContent = '当前：' + year + '年';
    document.getElementById('current-year-month').textContent = year + '年';
    
    currentYear = year;            // 更新全局年份变量
    
    // 渲染数据和更新统计
    renderYearBookData(year);
    updateStats();
    updateCharts();
}

/**
 * 选择月账本
 * @param {number} year - 年份
 * @param {number} month - 月份（1-12）
 */
function selectMonthBook(year, month) {
    selectedYearBook = year;                          // 设置选中的年账本
    selectedMonthBook = { year, month };              // 设置选中的月账本
    
    // 重新初始化账本菜单，确保状态正确（自动收起展开的列表）
    initLedgerMenu();
    
    // 更新界面显示
    document.getElementById('current-bookmark').textContent = '当前：' + year + '年' + month + '月';
    document.getElementById('current-year-month').textContent = year + '年' + month + '月';
    
    currentYear = year;                              // 更新全局年份变量
    currentMonth = month;                            // 更新全局月份变量
    
    // 更新账单详情按钮状态（根据是否选中账本决定是否可点击）
    updateBillDetailButtonStatus();
    
    // 渲染数据和更新统计
    renderMonthBookData(year, month);
    updateStats();
    updateCharts();
}

/**
 * 渲染年账本数据（详情页）
 * @param {number} year - 要渲染的年份
 */
function renderYearBookData(year) {
    showLoading();  // 显示加载状态
    
    // 使用setTimeout模拟异步加载效果
    setTimeout(() => {
        const records = getRecords();
        // 筛选出该年份的所有记录
        let yearRecords = records.filter(record => {
            const recordYear = new Date(record.date).getFullYear();
            return recordYear === year;
        });
        
        // 按日期降序排序（最新的在前）
        yearRecords.sort((a, b) => new Date(b.date) - new Date(a.date));
        filteredRecords = yearRecords;  // 更新筛选后的记录列表
        detailsPage = 1;                // 重置页码到第一页
        
        renderDetailsTable();  // 渲染详情表格
        hideLoading();        // 隐藏加载状态
    }, 300);
}

/**
 * 渲染月账本数据（详情页）
 * @param {number} year - 年份
 * @param {number} month - 月份（1-12）
 */
function renderMonthBookData(year, month) {
    showLoading();  // 显示加载状态
    
    // 使用setTimeout模拟异步加载效果
    setTimeout(() => {
        const records = getRecords();
        // 筛选出该年月的所有记录
        let monthRecords = records.filter(record => {
            const date = new Date(record.date);
            return date.getFullYear() === year && (date.getMonth() + 1) === month;
        });
        
        // 按日期降序排序（最新的在前）
        monthRecords.sort((a, b) => new Date(b.date) - new Date(a.date));
        filteredRecords = monthRecords;  // 更新筛选后的记录列表
        detailsPage = 1;                 // 重置页码到第一页
        
        renderDetailsTable();  // 渲染详情表格
        hideLoading();        // 隐藏加载状态
    }, 300);
}

/**
 * 显示详情页加载状态
 * 通过降低表格容器透明度来表示加载中
 */
function showLoading() {
    document.getElementById('details-table-container').style.opacity = '0.5';
}

/**
 * 隐藏详情页加载状态
 * 恢复表格容器正常透明度
 */
function hideLoading() {
    document.getElementById('details-table-container').style.opacity = '1';
}

/**
 * 账本数据存储键名常量
 * 用于在localStorage中存储账本结构数据
 */
const LEDGERS_STORAGE_KEY = 'ledgers';

/**
 * 确保指定年月的账本存在
 * 如果不存在则自动创建
 * @param {number} year - 年份
 * @param {number} month - 月份（1-12）
 */
function ensureLedgersExist(year, month) {
    const ledgers = getLedgers();
    
    // 如果年账本不存在，创建年账本
    if (!ledgers[year]) {
        ledgers[year] = {
            months: {},                              // 月份账本集合
            created: new Date().toISOString()        // 创建时间
        };
        console.log(`创建年账本: ${year}年`);
    }
    
    // 如果月账本不存在，创建月账本
    if (!ledgers[year].months[month]) {
        ledgers[year].months[month] = {
            created: new Date().toISOString()        // 创建时间
        };
        console.log(`创建月账本: ${year}年${month}月`);
    }
    
    // 保存账本数据
    saveLedgers(ledgers);
}

/**
 * 获取账本数据
 * @returns {object} - 账本结构数据
 * 结构: { year: { months: { month: { created: timestamp }, ... }, created: timestamp }, ... }
 */
function getLedgers() {
    const ledgers = localStorage.getItem(LEDGERS_STORAGE_KEY);
    return ledgers ? JSON.parse(ledgers) : {};
}

/**
 * 保存账本数据到localStorage
 * @param {object} ledgers - 账本结构数据
 */
function saveLedgers(ledgers) {
    localStorage.setItem(LEDGERS_STORAGE_KEY, JSON.stringify(ledgers));
}

/**
 * 检查并删除空账本
 * 当某个月份的最后一条记录被删除后，自动清理空账本
 * @param {number} year - 年份
 * @param {number} month - 月份（1-12）
 */
function checkAndDeleteEmptyLedger(year, month) {
    const records = getRecords();
    const ledgers = getLedgers();
    
    // 检查该年月是否还有任何账单记录
    const hasRecords = records.some(record => 
        record.year === year && record.month === month
    );
    
    // 如果没有记录了，执行删除操作
    if (!hasRecords) {
        // 删除月份账本
        if (ledgers[year] && ledgers[year].months[month]) {
            delete ledgers[year].months[month];
            
            // 检查该年份是否还有其他月份账本
            if (Object.keys(ledgers[year].months).length === 0) {
                // 如果没有其他月份，删除整个年账本
                delete ledgers[year];
            }
            
            // 保存更新后的账本数据
            saveLedgers(ledgers);
            
            // 检查是否删除的是当前选中的账本
            const isSelected = selectedMonthBook && 
                selectedMonthBook.year === year && 
                selectedMonthBook.month === month;
            
            // 如果删除的是当前选中的账本
            if (isSelected) {
                // 切换到未选择状态
                selectedYearBook = null;
                selectedMonthBook = null;
                
                // 更新当前年月为系统当前日期
                currentYear = new Date().getFullYear();
                currentMonth = new Date().getMonth() + 1;
                
                // 更新界面显示
                document.getElementById('current-bookmark').textContent = '当前：未选择';
                document.getElementById('current-year-month').textContent = '未选择';
                
                // 重新初始化账本菜单
                initLedgerMenu();
                
                // 更新账单详情按钮状态
                updateBillDetailButtonStatus();
                
                // 从账单详情界面退回到应用主界面
                closeBillDetailModal();
                showMainView();
                
                // 显示成功反馈提示
                alert('账本已自动删除，当前已切换到未选择状态');
            }
        }
    }
}

// 测试账本数据结构
function testLedgersData() {
    const ledgers = getLedgers();
    console.log('当前账本数据:', ledgers);
    
    if (Object.keys(ledgers).length === 0) {
        const testLedgers = {
            '2026': {
                months: {
                    '1': { created: new Date().toISOString() },
                    '2': { created: new Date().toISOString() },
                    '3': { created: new Date().toISOString() },
                    '4': { created: new Date().toISOString() }
                },
                created: new Date().toISOString()
            },
            '2025': {
                months: {
                    '12': { created: new Date().toISOString() }
                },
                created: new Date().toISOString()
            }
        };
        saveLedgers(testLedgers);
        console.log('创建测试账本数据:', testLedgers);
    }
}

// 初始化日期为当前日期
function initDate() {
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('date').value = today;
}

// 初始化分类下拉菜单
function initCategories() {
    updateCategories('income');
    initFilterCategories();
}

// 根据类型更新分类选项
function updateCategories(type) {
    const categorySelect = document.getElementById('category');
    categorySelect.innerHTML = '';
    
    // 添加默认提示选项"待选择" - 作为占位提示，不可选择
    const defaultOption = document.createElement('option');
    defaultOption.value = '';
    defaultOption.textContent = '待选择';
    defaultOption.selected = true;
    defaultOption.disabled = true;
    defaultOption.hidden = false; // 保持显示但不可选
    categorySelect.appendChild(defaultOption);
    
    // 添加具体分类选项
    categories[type].forEach(category => {
        const option = document.createElement('option');
        option.value = category;
        option.textContent = category;
        categorySelect.appendChild(option);
    });
    
    // 设置分类选择框初始状态为禁用
    categorySelect.disabled = true;
}

// 初始化筛选分类下拉菜单
function initFilterCategories() {
    const filterCategory = document.getElementById('filter-category');
    const allCategories = [...categories.income, ...categories.expense];
    
    filterCategory.innerHTML = '<option value="">全部</option>';
    allCategories.forEach(category => {
        const option = document.createElement('option');
        option.value = category;
        option.textContent = category;
        filterCategory.appendChild(option);
    });
}

// 初始化年份选择器
function initYearSelector() {
    const yearSelect = document.getElementById('year-select');
    const currentYear = new Date().getFullYear();
    
    for (let i = currentYear - 5; i <= currentYear + 2; i++) {
        const option = document.createElement('option');
        option.value = i;
        option.textContent = i;
        yearSelect.appendChild(option);
    }
}

// 从localStorage获取数据
function getRecords() {
    const records = localStorage.getItem(STORAGE_KEY);
    return records ? JSON.parse(records) : [];
}

// 保存数据到localStorage
function saveRecords(records) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    clearCache();
}

// 保存备注历史记录
function saveRemarkHistory() {
    localStorage.setItem('remark_history', JSON.stringify(remarkHistory));
}

// 按使用频率排序备注历史
function sortRemarkHistoryByFrequency() {
    remarkHistory.sort((a, b) => {
        // 先按使用次数降序排序
        if (b.count !== a.count) {
            return b.count - a.count;
        }
        // 次数相同时按最后使用时间降序排序
        return b.lastUsed - a.lastUsed;
    });
}

// 添加备注到历史记录
// 参数：remark - 备注内容, category - 关联的分类（可选）
// 返回值: true-添加成功, false-容量已满添加失败
function addToRemarkHistory(remark, category = '') {
    if (!remark || remark.trim() === '') return { success: false, reason: '备注内容为空' };
    
    const trimRemark = remark.trim();
    
    // 查找是否已存在该备注
    const existingIndex = remarkHistory.findIndex(item => {
        const itemText = typeof item === 'string' ? item : item.text;
        return itemText === trimRemark;
    });
    
    if (existingIndex !== -1) {
        // 如果存在，增加使用次数并更新最后使用时间
        if (typeof remarkHistory[existingIndex] === 'string') {
            // 迁移旧格式
            remarkHistory[existingIndex] = {
                text: trimRemark,
                count: 2,
                lastUsed: Date.now()
            };
            // 迁移旧分类绑定
            if (category) {
                bindRemarkToCategory(trimRemark, category);
            }
        } else {
            remarkHistory[existingIndex].count++;
            remarkHistory[existingIndex].lastUsed = Date.now();
            // 如果提供了新分类，自动绑定
            if (category) {
                bindRemarkToCategory(trimRemark, category);
            }
        }
        
        // 按使用频率排序
        sortRemarkHistoryByFrequency();
        
        // 保存到localStorage
        saveRemarkHistory();
        
        return { success: true, action: 'updated' };
    } else {
        // 检查容量是否已满
        if (remarkHistory.length >= MAX_REMARK_HISTORY) {
            return { success: false, reason: '已达到最大容量上限(' + MAX_REMARK_HISTORY + '个)，请删除不需要的备注后再添加' };
        }
        
        // 添加新备注
        remarkHistory.unshift({
            text: trimRemark,
            count: 1,
            lastUsed: Date.now()
        });
        
        // 如果提供了分类，自动绑定
        if (category) {
            bindRemarkToCategory(trimRemark, category);
        }
        
        // 按使用频率排序
        sortRemarkHistoryByFrequency();
        
        // 保存到localStorage
        saveRemarkHistory();
        
        return { success: true, action: 'added' };
    }
}

// 增加备注使用次数（点击标签时调用）
// 增加备注使用次数（点击标签时调用）
// 参数：index - 备注索引, category - 关联的分类（可选）
function incrementRemarkUsage(index, category = '') {
    if (index >= 0 && index < remarkHistory.length) {
        if (typeof remarkHistory[index] === 'string') {
            // 迁移旧格式
            const text = remarkHistory[index];
            remarkHistory[index] = {
                text: text,
                count: 2,
                lastUsed: Date.now(),
                category: category  // 记录分类关联
            };
        } else {
            remarkHistory[index].count++;
            remarkHistory[index].lastUsed = Date.now();
            // 如果提供了新分类且原分类为空，则更新分类
            if (category && !remarkHistory[index].category) {
                remarkHistory[index].category = category;
            }
        }
        
        // 重新排序
        sortRemarkHistoryByFrequency();
        saveRemarkHistory();
    }
}

// 显示备注容量警告
function showRemarkCapacityWarning(message) {
    // 创建一个提示消息元素
    const warningDiv = document.createElement('div');
    warningDiv.className = 'remark-capacity-warning';
    warningDiv.textContent = '⚠️ ' + message;
    warningDiv.style.cssText = `
        position: fixed;
        top: 20px;
        left: 50%;
        transform: translateX(-50%);
        background-color: #fff3cd;
        color: #856404;
        padding: 15px 25px;
        border-radius: 8px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
        z-index: 10000;
        font-size: 14px;
        max-width: 400px;
        text-align: center;
        animation: slideDown 0.3s ease-out;
    `;
    
    // 添加动画样式
    if (!document.getElementById('remark-warning-styles')) {
        const style = document.createElement('style');
        style.id = 'remark-warning-styles';
        style.textContent = `
            @keyframes slideDown {
                from { opacity: 0; transform: translateX(-50%) translateY(-20px); }
                to { opacity: 1; transform: translateX(-50%) translateY(0); }
            }
            @keyframes fadeOut {
                from { opacity: 1; }
                to { opacity: 0; }
            }
        `;
        document.head.appendChild(style);
    }
    
    document.body.appendChild(warningDiv);
    
    // 3秒后自动消失
    setTimeout(() => {
        warningDiv.style.animation = 'fadeOut 0.3s ease-out';
        setTimeout(() => {
            if (warningDiv.parentNode) {
                warningDiv.parentNode.removeChild(warningDiv);
            }
        }, 300);
    }, 3000);
}

// 渲染备注历史下拉菜单
function renderRemarkHistory() {
    const remarkInput = document.getElementById('edit-remark');
    
    // 清空之前的历史记录容器
    const existingContainer = document.getElementById('remark-history');
    if (existingContainer) {
        existingContainer.remove();
    }
    
    // 创建新的历史记录容器
    const historyContainer = document.createElement('div');
    historyContainer.id = 'remark-history';
    historyContainer.className = 'remark-history';
    
    // 添加到备注输入框下方
    remarkInput.parentNode.appendChild(historyContainer);
    
    if (remarkHistory.length === 0) {
        historyContainer.innerHTML = '<div class="history-empty">暂无历史备注</div>';
        return;
    }
    
    let historyHTML = '';
    remarkHistory.forEach(remark => {
        historyHTML += `
            <div class="history-item" onclick="selectRemarkFromHistory('${remark.replace(/'/g, "\\'")}')">
                ${remark}
            </div>
        `;
    });
    
    historyContainer.innerHTML = historyHTML;
    
    // 立即显示历史记录
    historyContainer.style.display = 'block';
}

// 从历史记录中选择备注
function selectRemarkFromHistory(remark) {
    document.getElementById('edit-remark').value = remark;
    // 隐藏历史记录
    const historyContainer = document.getElementById('remark-history');
    if (historyContainer) {
        historyContainer.style.display = 'none';
    }
}

// 显示备注历史
function showRemarkHistory() {
    const historyContainer = document.getElementById('remark-history');
    if (historyContainer) {
        historyContainer.style.display = 'block';
    } else {
        renderRemarkHistory();
    }
}

// 隐藏备注历史
function hideRemarkHistory() {
    const historyContainer = document.getElementById('remark-history');
    if (historyContainer) {
        setTimeout(() => {
            historyContainer.style.display = 'none';
        }, 200);
    }
}

// 保存当前年月到localStorage
function saveCurrentMonth() {
    localStorage.setItem(MONTH_STORAGE_KEY, JSON.stringify({ year: currentYear, month: currentMonth }));
}

// 从localStorage加载当前年月
function loadCurrentMonth() {
    const saved = localStorage.getItem(MONTH_STORAGE_KEY);
    if (saved) {
        const { year, month } = JSON.parse(saved);
        currentYear = year;
        currentMonth = month;
    }
}

// 格式化金额为货币格式
function formatCurrency(amount) {
    return '¥' + amount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// 计算今日收支
function calculateTodayStats() {
    const records = getRecords();
    const today = new Date().toISOString().split('T')[0];
    
    let income = 0;
    let expense = 0;
    
    records.forEach(record => {
        if (record.date === today) {
            if (record.type === 'income') {
                income += parseFloat(record.amount);
            } else {
                expense += parseFloat(record.amount);
            }
        }
    });
    
    const balance = income - expense;
    
    document.getElementById('today-income').textContent = formatCurrency(income);
    document.getElementById('today-expense').textContent = formatCurrency(expense);
    document.getElementById('today-balance').textContent = formatCurrency(balance);
}

// 更新趋势显示
function updateTrendDisplay(elementId, trend) {
    const trendElement = document.getElementById(elementId);
    if (trend > 0) {
        trendElement.className = 'stat-trend up';
        trendElement.innerHTML = `<span class="stat-trend-icon">↑</span><span class="trend-text">较昨日</span>`;
    } else if (trend < 0) {
        trendElement.className = 'stat-trend down';
        trendElement.innerHTML = `<span class="stat-trend-icon">↓</span><span class="trend-text">较昨日</span>`;
    } else {
        trendElement.className = 'stat-trend';
        trendElement.innerHTML = `<span class="stat-trend-icon">-</span><span class="trend-text">较昨日</span>`;
    }
}

// 计算指定年月的收支
function calculateMonthStats(year, month) {
    const cacheKey = `${year}-${month}`;
    
    if (dataCache[cacheKey]) {
        return dataCache[cacheKey];
    }
    
    const records = getRecords();
    
    let income = 0;
    let expense = 0;
    const monthRecords = [];
    const expenseByCategory = {};
    const dailyData = {};
    
    records.forEach(record => {
        const recordDate = new Date(record.date);
        if (recordDate.getFullYear() === year && recordDate.getMonth() + 1 === month) {
            if (record.type === 'income') {
                income += parseFloat(record.amount);
            } else {
                expense += parseFloat(record.amount);
                if (!expenseByCategory[record.category]) {
                    expenseByCategory[record.category] = 0;
                }
                expenseByCategory[record.category] += parseFloat(record.amount);
            }
            
            const day = recordDate.getDate();
            if (!dailyData[day]) {
                dailyData[day] = { income: 0, expense: 0 };
            }
            if (record.type === 'income') {
                dailyData[day].income += parseFloat(record.amount);
            } else {
                dailyData[day].expense += parseFloat(record.amount);
            }
            
            monthRecords.push(record);
        }
    });
    
    const balance = income - expense;
    
    dataCache[cacheKey] = { income, expense, balance, records: monthRecords, expenseByCategory, dailyData };
    
    return { income, expense, balance, records: monthRecords, expenseByCategory, dailyData };
}

// 计算当年各月收支数据
function calculateYearStats(year) {
    const records = getRecords();
    const monthlyData = [];
    
    for (let month = 1; month <= 12; month++) {
        let income = 0;
        let expense = 0;
        
        records.forEach(record => {
            const recordDate = new Date(record.date);
            if (recordDate.getFullYear() === year && recordDate.getMonth() + 1 === month) {
                if (record.type === 'income') {
                    income += parseFloat(record.amount);
                } else {
                    expense += parseFloat(record.amount);
                }
            }
        });
        
        monthlyData.push({ month, income, expense });
    }
    
    return monthlyData;
}

// 计算本年收支
function calculateYearTotalStats(year) {
    const records = getRecords();
    
    let income = 0;
    let expense = 0;
    
    records.forEach(record => {
        const recordDate = new Date(record.date);
        if (recordDate.getFullYear() === year) {
            if (record.type === 'income') {
                income += parseFloat(record.amount);
            } else {
                expense += parseFloat(record.amount);
            }
        }
    });
    
    const balance = income - expense;
    
    return { income, expense, balance };
}

// 更新年份统计显示
function updateYearStatsDisplay() {
    const { income, expense, balance } = calculateYearTotalStats(currentYear);
    
    document.getElementById('year-income').textContent = formatCurrency(income);
    document.getElementById('year-expense').textContent = formatCurrency(expense);
    document.getElementById('year-balance').textContent = formatCurrency(balance);
}

// 清除缓存
function clearCache() {
    dataCache = {};
}

// 计算指定年份的总收支
function calculateYearTotalStats(year) {
    const records = getRecords();
    
    let income = 0;
    let expense = 0;
    
    records.forEach(record => {
        const recordDate = new Date(record.date);
        if (recordDate.getFullYear() === year) {
            if (record.type === 'income') {
                income += parseFloat(record.amount);
            } else {
                expense += parseFloat(record.amount);
            }
        }
    });
    
    const balance = income - expense;
    return { income, expense, balance };
}

// 计算总收支
function calculateTotalStats() {
    const records = getRecords();
    
    let income = 0;
    let expense = 0;
    
    records.forEach(record => {
        if (record.type === 'income') {
            income += parseFloat(record.amount);
        } else {
            expense += parseFloat(record.amount);
        }
    });
    
    const balance = income - expense;
    return { income, expense, balance };
}

// 更新月份统计显示
function updateMonthStatsDisplay() {
    const { income, expense, balance } = calculateMonthStats(currentYear, currentMonth);
    
    document.getElementById('month-income').textContent = formatCurrency(income);
    document.getElementById('month-expense').textContent = formatCurrency(expense);
    document.getElementById('month-balance').textContent = formatCurrency(balance);
}

// 更新本年统计显示
function updateYearStatsDisplay() {
    const { income, expense, balance } = calculateYearTotalStats(currentYear);
    
    document.getElementById('year-income').textContent = formatCurrency(income);
    document.getElementById('year-expense').textContent = formatCurrency(expense);
    document.getElementById('year-balance').textContent = formatCurrency(balance);
}

// 更新总收支统计显示
function updateTotalStatsDisplay() {
    const { income, expense, balance } = calculateTotalStats();
    
    document.getElementById('total-income').textContent = formatCurrency(income);
    document.getElementById('total-expense').textContent = formatCurrency(expense);
    document.getElementById('total-balance').textContent = formatCurrency(balance);
}

// 获取上个月数据
function getLastMonthData() {
    let lastMonth = currentMonth - 1;
    let lastYear = currentYear;
    
    if (lastMonth < 1) {
        lastMonth = 12;
        lastYear -= 1;
    }
    
    return calculateMonthStats(lastYear, lastMonth);
}

// 渲染记录列表
function renderRecords() {
    const { records } = calculateMonthStats(currentYear, currentMonth);
    const recordsList = document.getElementById('records-list');
    
    records.sort((a, b) => new Date(b.date) - new Date(a.date));
    
    recordsList.innerHTML = '';
    
    if (records.length === 0) {
        recordsList.innerHTML = '<p style="text-align: center; color: #999; padding: 20px;">该月份暂无记录</p>';
        return;
    }
    
    records.slice(0, 10).forEach(record => {
        const recordItem = document.createElement('div');
        recordItem.className = 'record-item';
        
        recordItem.innerHTML = `
            <div class="record-header">
                <span class="record-date">${record.date}</span>
                <span class="record-amount ${record.type}">${formatCurrency(parseFloat(record.amount))}</span>
            </div>
            <div class="record-details">
                <span class="record-category">${record.type === 'income' ? '收入' : '支出'} - ${record.category}</span>
                <button class="delete-btn" onclick="deleteRecord('${record.id}')">删除</button>
            </div>
            ${record.remark ? `<div class="record-remark">${record.remark}</div>` : ''}
        `;
        
        recordsList.appendChild(recordItem);
    });
}

// 删除记录
function deleteRecord(id) {
    if (confirm('确定要删除这条记录吗？')) {
        const records = getRecords();
        const recordToDelete = records.find(record => record.id === id);
        const updatedRecords = records.filter(record => record.id !== id);
        saveRecords(updatedRecords);
        
        // 检查并删除空账本
        if (recordToDelete) {
            checkAndDeleteEmptyLedger(recordToDelete.year, recordToDelete.month);
        }
        
        updateStats();
        updateCharts();
    }
}

// 确认删除所有账单
function confirmDeleteAllRecords() {
    const records = getRecords();
    
    if (records.length === 0) {
        alert('当前没有账单记录可删除');
        return;
    }
    
    const confirmed = confirm('确定要删除所有账单吗？此操作不可撤销。');
    
    if (confirmed) {
        deleteAllRecords();
    }
}

// 删除所有账单
function deleteAllRecords() {
    try {
        // 保存一个空数组，删除所有账单
        saveRecords([]);
        
        // 清除所有账本数据
        saveLedgers({});
        
        // 清除账单详情缓存
        billDetailCache = {
            data: null,
            year: null,
            month: null,
            timestamp: null
        };
        
        // 重置选择状态
        selectedYearBook = null;
        selectedMonthBook = null;
        
        // 更新界面显示
        document.getElementById('current-bookmark').textContent = '当前：未选择';
        document.getElementById('current-year-month').textContent = '未选择';
        
        // 重新初始化账本菜单
        initLedgerMenu();
        
        // 更新账单详情按钮状态
        updateBillDetailButtonStatus();
        
        // 更新统计数据和图表
        updateStats();
        updateCharts();
        
        // 刷新详情表格
        renderDetailsTable();
        
        // 显示操作成功的反馈提示
        alert('所有账单已成功删除');
    } catch (error) {
        console.error('删除所有账单失败:', error);
        alert('删除失败，请稍后重试');
    }
}

// 计算总收支
function calculateTotalStats() {
    const records = getRecords();
    let totalIncome = 0;
    let totalExpense = 0;
    
    records.forEach(record => {
        if (record.type === 'income') {
            totalIncome += parseFloat(record.amount);
        } else {
            totalExpense += parseFloat(record.amount);
        }
    });
    
    const totalBalance = totalIncome - totalExpense;
    
    return { income: totalIncome, expense: totalExpense, balance: totalBalance };
}

// 更新总收支显示
function updateTotalStatsDisplay() {
    const { income, expense, balance } = calculateTotalStats();
    
    document.getElementById('total-income').textContent = formatCurrency(income);
    document.getElementById('total-expense').textContent = formatCurrency(expense);
    document.getElementById('total-balance').textContent = formatCurrency(balance);
}

// 更新所有统计数据
function updateStats() {
    // 获取当前系统日期
    const now = new Date();
    const currentSystemYear = now.getFullYear();
    const currentSystemMonth = now.getMonth() + 1;
    
    // 检查是否选择了月账本
    const isCurrentMonth = selectedMonthBook && 
        selectedMonthBook.year === currentSystemYear && 
        selectedMonthBook.month === currentSystemMonth;
    
    // 显示或隐藏相应的模块
    const monthCard = document.querySelector('.month-card');
    const yearCard = document.querySelector('.year-card');
    const statsContainer = document.querySelector('.stats-container');
    
    // 使用requestAnimationFrame确保动画在浏览器重绘周期中执行
    requestAnimationFrame(() => {
        // 移除hidden类
        requestAnimationFrame(() => {
            monthCard.classList.remove('hidden');
            yearCard.classList.remove('hidden');
        });
        
        // 更新卡片标题
        if (isCurrentMonth) {
            document.querySelector('.month-card h3').textContent = '本月收支';
            document.querySelector('.year-card h3').textContent = '本年收支';
        } else {
            document.querySelector('.month-card h3').textContent = '此月收支';
            document.querySelector('.year-card h3').textContent = '此年收支';
        }
    });
    
    // 检查是否未选择账本
    if (!selectedYearBook) {
        // 显示未选择状态的统计数据
        document.getElementById('month-income').textContent = '¥0.00';
        document.getElementById('month-expense').textContent = '¥0.00';
        document.getElementById('month-balance').textContent = '¥0.00';
        document.getElementById('year-income').textContent = '¥0.00';
        document.getElementById('year-expense').textContent = '¥0.00';
        document.getElementById('year-balance').textContent = '¥0.00';
        document.getElementById('total-income').textContent = '¥0.00';
        document.getElementById('total-expense').textContent = '¥0.00';
        document.getElementById('total-balance').textContent = '¥0.00';
        return;
    }
    
    // 先计算数据，再更新显示
    requestAnimationFrame(() => {
        updateMonthStatsDisplay();
        updateYearStatsDisplay();
        updateTotalStatsDisplay();
    });
}

// 切换到指定年月
function switchToMonth(year, month) {
    const now = new Date();
    const currentYearMonth = now.getFullYear() * 12 + (now.getMonth() + 1);
    const targetYearMonth = year * 12 + month;
    
    if (targetYearMonth > currentYearMonth) {
        alert('不能查看未来月份的记录');
        return false;
    }
    
    currentYear = year;
    currentMonth = month;
    
    document.getElementById('year-select').value = year;
    document.getElementById('month-select').value = month;
    
    saveCurrentMonth();
    
    updateStats();
    updateCharts();
    
    return true;
}

// 切换到上个月
function goToPrevMonth() {
    let newYear = currentYear;
    let newMonth = currentMonth - 1;
    
    if (newMonth < 1) {
        newYear -= 1;
        newMonth = 12;
    }
    
    switchToMonth(newYear, newMonth);
}

// 切换到下个月
function goToNextMonth() {
    let newYear = currentYear;
    let newMonth = currentMonth + 1;
    
    if (newMonth > 12) {
        newYear += 1;
        newMonth = 1;
    }
    
    switchToMonth(newYear, newMonth);
}

// 初始化饼图
function initPieChart() {
    const ctx = document.getElementById('expense-pie-chart').getContext('2d');
    
    pieChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: [],
            datasets: [{
                data: [],
                backgroundColor: [
                    '#FF6384', '#36A2EB', '#FFCE56', '#4BC0C0',
                    '#9966FF', '#FF9F40', '#8AC440', '#FF5722'
                ],
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'right',
                    labels: {
                        color: '#000000',
                        font: {
                            weight: 'bold'
                        }
                    }
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const label = context.label || '';
                            const value = context.raw || 0;
                            const total = context.dataset.data.reduce((a, b) => a + b, 0);
                            const percentage = total > 0 ? ((value / total) * 100).toFixed(1) + '%' : '0%';
                            return `${label}: ${formatCurrency(value)} (${percentage})`;
                        }
                    },
                    titleColor: '#000000',
                    bodyColor: '#000000',
                    font: {
                        weight: 'bold'
                    }
                }
            },
            animation: {
                animateScale: true,
                animateRotate: true
            }
        }
    });
}

// 初始化当月每日趋势图
function initMonthTrendChart() {
    const ctx = document.getElementById('month-trend-line-chart').getContext('2d');
    
    monthTrendChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: [],
            datasets: [
                {
                    label: '收入',
                    data: [],
                    borderColor: '#27ae60',
                    backgroundColor: 'rgba(39, 174, 96, 0.1)',
                    tension: 0.4,
                    fill: true,
                    yAxisID: 'y'
                },
                {
                    label: '支出',
                    data: [],
                    borderColor: '#e74c3c',
                    backgroundColor: 'rgba(231, 76, 60, 0.1)',
                    tension: 0.4,
                    fill: true,
                    yAxisID: 'y1'
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'top',
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const label = context.dataset.label || '';
                            const value = context.raw || 0;
                            return `${label}: ${formatCurrency(value)}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    title: {
                        display: true,
                        text: '日期',
                        color: '#000000',
                        font: {
                            weight: 'bold'
                        }
                    },
                    grid: {
                        display: false
                    },
                    border: {
                        width: 2,
                        color: '#000000'
                    },
                    ticks: {
                        color: '#000000',
                        font: {
                            weight: 'bold'
                        },
                        maxRotation: 45,
                        minRotation: 0,
                        autoSkip: true,
                        maxTicksLimit: 10
                    }
                },
                y: {
                    type: 'linear',
                    display: true,
                    position: 'left',
                    title: {
                        display: true,
                        text: '收入',
                        color: '#000000',
                        font: {
                            weight: 'bold'
                        }
                    },
                    beginAtZero: true,
                    ticks: {
                        callback: function(value) {
                            return '¥' + value.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
                        },
                        maxTicksLimit: 5,
                        color: '#000000',
                        font: {
                            weight: 'bold'
                        }
                    },
                    grid: {
                        display: false
                    },
                    border: {
                        width: 2,
                        color: '#000000'
                    },
                    padding: {
                        top: 10,
                        bottom: 10
                    }
                },
                y1: {
                    type: 'linear',
                    display: true,
                    position: 'right',
                    title: {
                        display: true,
                        text: '支出',
                        color: '#000000',
                        font: {
                            weight: 'bold'
                        }
                    },
                    beginAtZero: true,
                    ticks: {
                        callback: function(value) {
                            return '¥' + value.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
                        },
                        maxTicksLimit: 5,
                        color: '#000000',
                        font: {
                            weight: 'bold'
                        }
                    },
                    grid: {
                        display: false
                    },
                    border: {
                        width: 2,
                        color: '#000000'
                    },
                    padding: {
                        top: 10,
                        bottom: 10
                    }
                }
            },
            animation: {
                duration: 1000
            }
        }
    });
}

// 初始化当年收支对比图
function initYearTrendChart() {
    const ctx = document.getElementById('year-trend-line-chart').getContext('2d');
    
    yearTrendChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
            datasets: [
                {
                    label: '收入',
                    data: [],
                    borderColor: '#27ae60',
                    backgroundColor: 'rgba(39, 174, 96, 0.1)',
                    tension: 0.4,
                    fill: true
                },
                {
                    label: '支出',
                    data: [],
                    borderColor: '#e74c3c',
                    backgroundColor: 'rgba(231, 76, 60, 0.1)',
                    tension: 0.4,
                    fill: true
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'top',
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const label = context.dataset.label || '';
                            const value = context.raw || 0;
                            return `${label}: ${formatCurrency(value)}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    title: {
                        display: true,
                        text: '月份',
                        color: '#000000',
                        font: {
                            weight: 'bold'
                        }
                    },
                    grid: {
                        display: false
                    },
                    border: {
                        width: 2,
                        color: '#000000'
                    },
                    ticks: {
                        color: '#000000',
                        font: {
                            weight: 'bold'
                        }
                    }
                },
                y: {
                    beginAtZero: true,
                    title: {
                        display: true,
                        text: '金额',
                        color: '#000000',
                        font: {
                            weight: 'bold'
                        }
                    },
                    ticks: {
                        callback: function(value) {
                            return '¥' + value.toLocaleString('zh-CN');
                        },
                        maxTicksLimit: 5,
                        color: '#000000',
                        font: {
                            weight: 'bold'
                        }
                    },
                    grid: {
                        display: false
                    },
                    border: {
                        width: 2,
                        color: '#000000'
                    }
                }
            },
            animation: {
                duration: 1000
            }
        }
    });
}

// 更新饼图数据
function updatePieChart() {
    const { expenseByCategory } = calculateMonthStats(currentYear, currentMonth);
    
    const labels = Object.keys(expenseByCategory);
    const data = Object.values(expenseByCategory);
    
    document.getElementById('pie-loading').style.display = 'flex';
    
    setTimeout(() => {
        pieChart.data.labels = labels;
        pieChart.data.datasets[0].data = data;
        pieChart.update();
        document.getElementById('pie-loading').style.display = 'none';
    }, 300);
}

// 更新当月每日趋势图
function updateMonthTrendChart() {
    const { dailyData } = calculateMonthStats(currentYear, currentMonth);
    const daysInMonth = new Date(currentYear, currentMonth, 0).getDate();
    
    const labels = [];
    const incomeData = [];
    const expenseData = [];
    
    for (let day = 1; day <= daysInMonth; day++) {
        labels.push(day + '日');
        const dayData = dailyData[day] || { income: 0, expense: 0 };
        incomeData.push(dayData.income);
        expenseData.push(dayData.expense);
    }
    
    // 计算收入和支出的最大值
    const maxIncome = Math.max(...incomeData, 0);
    const maxExpense = Math.max(...expenseData, 0);
    
    // 计算合适的刻度范围
    const incomeRange = calculateRange(maxIncome);
    const expenseRange = calculateRange(maxExpense);
    
    // 根据当月天数调整X轴刻度间隔
    let maxTicksLimit = 10;
    if (daysInMonth > 30) {
        maxTicksLimit = 15;
    } else if (daysInMonth < 10) {
        maxTicksLimit = 5;
    }
    
    document.getElementById('month-trend-loading').style.display = 'flex';
    
    setTimeout(() => {
        monthTrendChart.data.labels = labels;
        monthTrendChart.data.datasets[0].data = incomeData;
        monthTrendChart.data.datasets[1].data = expenseData;
        
        // 更新坐标轴配置
        monthTrendChart.options.scales.y.max = incomeRange;
        monthTrendChart.options.scales.y1.max = expenseRange;
        monthTrendChart.options.scales.x.ticks.maxTicksLimit = maxTicksLimit;
        
        monthTrendChart.update();
        document.getElementById('month-trend-loading').style.display = 'none';
    }, 300);
}

// 计算合适的刻度范围
function calculateRange(value) {
    if (value === 0) return 1000;
    
    // 调整为数据最大值占总刻度范围的80%±5%范围内
    const minTargetRange = value / 0.85; // 85%上限
    const maxTargetRange = value / 0.75; // 75%下限
    
    // 计算数量级
    const magnitude = Math.pow(10, Math.floor(Math.log10(maxTargetRange)));
    
    // 计算合适的最大值，确保为整数且在目标范围内
    let range = Math.ceil(maxTargetRange / magnitude) * magnitude;
    
    // 确保范围至少为1000
    if (range < 1000) range = 1000;
    
    // 确保刻度间隔均匀，使用常见的间隔值
    const intervals = [1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000];
    for (let interval of intervals) {
        if (interval >= range) {
            range = interval;
            break;
        }
    }
    
    return range;
}

// 更新当年收支对比图
function updateYearTrendChart() {
    const yearlyData = calculateYearStats(currentYear);
    
    const incomeData = yearlyData.map(item => item.income);
    const expenseData = yearlyData.map(item => item.expense);
    
    // 计算收入和支出的最大值
    const maxIncome = Math.max(...incomeData, 0);
    const maxExpense = Math.max(...expenseData, 0);
    
    // 计算合适的刻度范围
    const maxValue = Math.max(maxIncome, maxExpense);
    const chartRange = calculateRange(maxValue);
    
    document.getElementById('year-trend-loading').style.display = 'flex';
    
    setTimeout(() => {
        yearTrendChart.data.datasets[0].data = incomeData;
        yearTrendChart.data.datasets[1].data = expenseData;
        
        // 更新坐标轴配置
        yearTrendChart.options.scales.y.max = chartRange;
        
        yearTrendChart.update();
        document.getElementById('year-trend-loading').style.display = 'none';
    }, 300);
}

// 更新所有图表
function updateCharts() {
    // 检查是否未选择账本
    if (!selectedYearBook) {
        // 显示未选择状态的图表数据
        updateEmptyCharts();
        return;
    }
    
    updatePieChart();
    updateMonthTrendChart();
    updateYearTrendChart();
}

// 更新空状态图表
function updateEmptyCharts() {
    // 更新饼图
    pieChart.data.labels = [];
    pieChart.data.datasets[0].data = [];
    pieChart.update();
    
    // 更新当月趋势图
    monthTrendChart.data.labels = [];
    monthTrendChart.data.datasets[0].data = [];
    monthTrendChart.data.datasets[1].data = [];
    monthTrendChart.update();
    
    // 更新当年趋势图
    yearTrendChart.data.datasets[0].data = Array(12).fill(0);
    yearTrendChart.data.datasets[1].data = Array(12).fill(0);
    yearTrendChart.update();
}

// 打开记一笔弹窗
function openAddRecordModal() {
    document.getElementById('add-record-modal').style.display = 'flex';
    initDate();
    
    // 重置分类选择框为禁用状态
    const categorySelect = document.getElementById('category');
    categorySelect.disabled = true;
    categorySelect.value = '';
    
    // 清空金额输入框
    const amountInput = document.getElementById('amount');
    amountInput.value = '';
    
    // 渲染全部快捷备注（未选择分类时显示全部）
    renderAddRemarkTags();
    
    // 禁用记一笔弹窗主表单区域的滑动功能（不影响快捷备注区域）
    const modalBody = document.querySelector('#add-record-modal .modal-body');
    const formElement = document.querySelector('#add-record-modal form');
    
    if (formElement) {
        // 只在form元素上禁用鼠标滚轮滑动
        formElement.addEventListener('wheel', function(e) {
            e.preventDefault();
            e.stopPropagation();
        }, { passive: false });
        
        // 只在form元素上禁用触摸滑动
        formElement.addEventListener('touchmove', function(e) {
            e.preventDefault();
            e.stopPropagation();
        }, { passive: false });
    }
    
    // 绑定金额输入框事件：输入金额后启用分类选择
    if (amountInput) {
        amountInput.oninput = function() {
            const value = this.value.trim();
            if (value !== '') {
                // 有金额输入时启用分类选择框
                categorySelect.disabled = false;
            } else {
                // 金额为空时禁用分类选择框并重置
                categorySelect.disabled = true;
                categorySelect.value = '';
                // 重新渲染全部快捷备注
                renderAddRemarkTags();
            }
        };
    }
    
    // 绑定分类选择事件：选择分类后筛选快捷备注
    if (categorySelect) {
        categorySelect.onchange = function() {
            renderAddRemarkTags();
        };
    }
}

// 关闭记一笔弹窗
function closeAddRecordModal() {
    document.getElementById('add-record-modal').style.display = 'none';
}

// 显示主视图
function showMainView() {
    document.getElementById('main-view').style.display = 'block';
    document.getElementById('details-view').style.display = 'none';
    document.getElementById('view-details-btn').classList.add('active');
}

// 显示账目详情视图
function showDetailsView() {
    document.getElementById('main-view').style.display = 'none';
    document.getElementById('details-view').style.display = 'block';
    document.getElementById('view-details-btn').classList.remove('active');
    
    initSidebarDropdown();
    
    if (selectedMonthBook) {
        renderMonthBookData(selectedMonthBook.year, selectedMonthBook.month);
        updateStats();
        updateCharts();
    } else if (selectedYearBook) {
        renderYearBookData(selectedYearBook);
        updateStats();
        updateCharts();
    } else {
        renderDetailsTable();
    }
}

// 筛选和排序记录
function getFilteredRecords() {
    let records = getRecords();
    
    const searchText = document.getElementById('search-input').value.toLowerCase();
    const typeFilter = document.getElementById('filter-type').value;
    const categoryFilter = document.getElementById('filter-category').value;
    const sortBy = document.getElementById('sort-by').value;
    
    if (searchText) {
        records = records.filter(record => 
            record.remark.toLowerCase().includes(searchText) ||
            record.category.toLowerCase().includes(searchText)
        );
    }
    
    if (typeFilter) {
        records = records.filter(record => record.type === typeFilter);
    }
    
    if (categoryFilter) {
        records = records.filter(record => record.category === categoryFilter);
    }
    
    const [field, order] = sortBy.split('-');
    records.sort((a, b) => {
        let valueA, valueB;
        
        if (field === 'date') {
            valueA = new Date(a.date);
            valueB = new Date(b.date);
        } else if (field === 'amount') {
            valueA = parseFloat(a.amount);
            valueB = parseFloat(b.amount);
        } else if (field === 'type') {
            valueA = a.type;
            valueB = b.type;
        } else if (field === 'category') {
            valueA = a.category;
            valueB = b.category;
        }
        
        if (order === 'asc') {
            return valueA > valueB ? 1 : -1;
        } else {
            return valueA < valueB ? 1 : -1;
        }
    });
    
    return records;
}

// 渲染账目详情表格
function renderDetailsTable() {
    filteredRecords = getFilteredRecords();
    const totalPages = Math.ceil(filteredRecords.length / detailsPageSize) || 1;
    
    if (detailsPage > totalPages) detailsPage = totalPages;
    
    const startIndex = (detailsPage - 1) * detailsPageSize;
    const endIndex = startIndex + detailsPageSize;
    const pageRecords = filteredRecords.slice(startIndex, endIndex);
    
    const tableBody = document.getElementById('details-table-body');
    const emptyState = document.getElementById('empty-details');
    const tableContainer = document.getElementById('details-table-container');
    const pagination = document.getElementById('pagination');
    
    if (filteredRecords.length === 0) {
        tableContainer.style.display = 'none';
        emptyState.style.display = 'block';
        pagination.style.display = 'none';
        return;
    }
    
    tableContainer.style.display = 'block';
    emptyState.style.display = 'none';
    pagination.style.display = 'flex';
    
    tableBody.innerHTML = '';
    
    pageRecords.forEach(record => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${record.date}</td>
            <td>${record.type === 'income' ? '收入' : '支出'}</td>
            <td>${record.category}</td>
            <td class="${record.type === 'income' ? 'amount-income' : 'amount-expense'}">${formatCurrency(parseFloat(record.amount))}</td>
            <td>${record.remark || '-'}</td>
            <td class="action-cell">
                <button class="delete-btn" onclick="deleteDetailRecord('${record.id}')">删除</button>
            </td>
        `;
        tableBody.appendChild(tr);
    });
    
    document.getElementById('page-info').textContent = `第 ${detailsPage} 页，共 ${totalPages} 页`;
    document.getElementById('prev-page').disabled = detailsPage <= 1;
    document.getElementById('next-page').disabled = detailsPage >= totalPages;
}

// 删除详情页记录
function deleteDetailRecord(id) {
    if (confirm('确定要删除这条记录吗？')) {
        // 保存当前滚动位置
        const scrollPosition = window.scrollY;
        const tableContainer = document.getElementById('details-table-container');
        const containerScrollTop = tableContainer ? tableContainer.scrollTop : 0;
        
        // 标记是否需要恢复滚动位置
        let shouldRestoreScroll = true;
        
        const records = getRecords();
        const recordToDelete = records.find(record => record.id === id);
        const updatedRecords = records.filter(record => record.id !== id);
        saveRecords(updatedRecords);
        
        // 检查并删除空账本
        if (recordToDelete) {
            // 检查是否会切换到未选择状态
            const isSelected = selectedMonthBook && 
                selectedMonthBook.year === recordToDelete.year && 
                selectedMonthBook.month === recordToDelete.month;
            
            checkAndDeleteEmptyLedger(recordToDelete.year, recordToDelete.month);
            
            // 如果切换到了未选择状态，就不需要恢复滚动位置了
            if (isSelected && !selectedMonthBook) {
                shouldRestoreScroll = false;
            }
        }
        
        updateStats();
        updateCharts();
        
        renderDetailsTable();
        
        // 恢复滚动位置
        if (shouldRestoreScroll) {
            setTimeout(() => {
                window.scrollTo(0, scrollPosition);
                if (tableContainer) {
                    tableContainer.scrollTop = containerScrollTop;
                }
            }, 100); // 等待DOM更新完成
        }
    }
}

// 导出数据
function exportRecords() {
    const records = getRecords();
    
    if (records.length === 0) {
        alert('暂无数据可导出');
        return;
    }
    
    // 准备导出数据
    const exportData = records.map(record => ({
        '日期': record.date,
        '类型': record.type === 'income' ? '收入' : '支出',
        '分类': record.category,
        '金额': parseFloat(record.amount),
        '备注': record.remark || ''
    }));
    
    // 创建工作簿和工作表
    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, '账目记录');
    
    // 设置列宽
    worksheet['!cols'] = [
        { wch: 12 },  // 日期
        { wch: 8 },   // 类型
        { wch: 10 },  // 分类
        { wch: 12 },  // 金额
        { wch: 30 }   // 备注
    ];
    
    // 导出Excel文件
    const fileName = `账目记录_${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(workbook, fileName);
}

// 导出侧边栏按钮数据
function exportFromSidebar() {
    exportRecords();
}

// 金额输入验证函数
function validateAmount(value) {
    const regex = /^-?[0-9]*\.?[0-9]{0,2}$/;
    return regex.test(value);
}

// 表单提交处理
function handleFormSubmit(e) {
    e.preventDefault();
    
    const date = document.getElementById('date').value;
    const amount = document.getElementById('amount').value.trim();
    const type = document.querySelector('input[name="type"]:checked').value;
    const category = document.getElementById('category').value;
    const remark = document.getElementById('remark').value;
    
    if (!date || !amount || !type || !category) {
        alert('请填写所有必填字段');
        return;
    }
    
    if (!validateAmount(amount)) {
        alert('金额格式不正确，请输入数字，可包含最多一个小数点和两位小数');
        return;
    }
    
    const parsedAmount = Math.abs(parseFloat(amount));
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
        alert('金额必须大于0');
        return;
    }
    
    const recordDate = new Date(date);
    const year = recordDate.getFullYear();
    const month = recordDate.getMonth() + 1;
    
    ensureLedgersExist(year, month);
    
    // 确定最终的交易类型
    let finalType = type;
    if (amount.startsWith('-')) {
        finalType = 'expense';
    }
    
    const record = {
        id: Date.now().toString(),
        date,
        amount: parsedAmount.toFixed(2),
        type: finalType,
        category,
        remark,
        year,
        month
    };
    
    const records = getRecords();
    records.push(record);
    saveRecords(records);
    
    // 保存备注到历史记录（同时记录关联的分类）
    if (remark.trim()) {
        const result = addToRemarkHistory(remark, category);
        if (!result.success && result.reason !== '备注内容为空') {
            // 显示容量提示但不阻止账单保存
            showRemarkCapacityWarning(result.reason);
        }
        // 刷新快捷备注面板
        renderRemarkTags();
        renderAddRemarkTags();
        renderBatchRemarkTags();
    }
    
    document.getElementById('amount').value = '';
    document.getElementById('remark').value = '';
    
    updateStats();
    updateCharts();
}

// 事件监听器
function setupEventListeners() {
    document.querySelectorAll('input[name="type"]').forEach(radio => {
        radio.addEventListener('change', function() {
            updateCategories(this.value);
        });
    });
    
    document.getElementById('expense-form').addEventListener('submit', function(e) {
        const continuousRecord = document.getElementById('continuous-record').checked;
        handleFormSubmit(e);
        
        if (continuousRecord) {
            document.getElementById('amount').value = '';
            document.getElementById('remark').value = '';
            document.getElementById('continuous-record').checked = true;
        } else {
            closeAddRecordModal();
        }
    });
    
    document.getElementById('home-btn').addEventListener('click', showMainView);
    document.getElementById('add-record-btn').addEventListener('click', openAddRecordModal);
    document.getElementById('cancel-record').addEventListener('click', closeAddRecordModal);
    document.getElementById('save-record').addEventListener('click', function(e) {
        e.preventDefault();
        const continuousRecord = document.getElementById('continuous-record').checked;
        handleFormSubmit(e);
        
        if (continuousRecord) {
            document.getElementById('amount').value = '';
            document.getElementById('remark').value = '';
            document.getElementById('continuous-record').checked = true;
        } else {
            closeAddRecordModal();
        }
    });
    
    const amountInput = document.getElementById('amount');
    amountInput.addEventListener('input', function(e) {
        let value = e.target.value;
        
        // 移除非数字、小数点和负号
        value = value.replace(/[^0-9.-]/g, '');
        
        // 处理负号
        const hasNegative = value.startsWith('-');
        // 移除所有负号，然后只在开头添加一个
        value = value.replace(/-/g, '');
        if (hasNegative) {
            value = '-' + value;
        }
        
        // 处理小数点
        const parts = value.split('.');
        if (parts.length > 2) {
            // 只保留第一个小数点
            value = parts[0] + '.' + parts.slice(1).join('');
        }
        
        // 限制小数位数为2位
        if (parts.length === 2 && parts[1].length > 2) {
            value = parts[0] + '.' + parts[1].substring(0, 2);
        }
        
        // 限制输入长度
        if (value.length > 10) {
            value = value.substring(0, 10);
        }
        
        // 处理特殊情况
        if (value === '.') {
            value = '0.';
        } else if (value === '-') {
            // 只输入负号时保持不变
        } else if (value.startsWith('-.') && !value.startsWith('-0.')) {
            value = '-0.' + value.substring(2);
        }
        
        e.target.value = value;
        
        // 自动切换收支类型
        const incomeRadio = document.querySelector('input[name="type"][value="income"]');
        const expenseRadio = document.querySelector('input[name="type"][value="expense"]');
        
        if (value.startsWith('-')) {
            expenseRadio.checked = true;
            expenseRadio.parentElement.classList.add('auto-selected');
            incomeRadio.parentElement.classList.remove('auto-selected');
            updateCategories('expense');
        } else if (value && value !== '-') {
            incomeRadio.checked = true;
            incomeRadio.parentElement.classList.add('auto-selected');
            expenseRadio.parentElement.classList.remove('auto-selected');
            updateCategories('income');
        }
    });
    
    window.addEventListener('click', function(event) {
        const modal = document.getElementById('add-record-modal');
        if (event.target === modal) {
            closeAddRecordModal();
        }
    });
    
    document.getElementById('back-btn').addEventListener('click', showMainView);
    document.getElementById('export-btn').addEventListener('click', exportRecords);
    document.getElementById('export-btn-sidebar').addEventListener('click', exportFromSidebar);
    document.getElementById('delete-all-btn').addEventListener('click', confirmDeleteAllRecords);
    
    const dropdownToggle = document.querySelector('.dropdown-toggle');
    const sidebarDropdown = document.querySelector('.sidebar-dropdown');
    
    dropdownToggle.addEventListener('click', function(e) {
        e.stopPropagation();
        sidebarDropdown.classList.toggle('active');
    });
    
    document.addEventListener('click', function(event) {
        if (!sidebarDropdown.contains(event.target)) {
            sidebarDropdown.classList.remove('active');
        }
    });
    
    document.getElementById('search-input').addEventListener('input', function() {
        detailsPage = 1;
        renderDetailsTable();
    });
    
    document.getElementById('filter-type').addEventListener('change', function() {
        detailsPage = 1;
        renderDetailsTable();
    });
    
    document.getElementById('filter-category').addEventListener('change', function() {
        detailsPage = 1;
        renderDetailsTable();
    });
    
    document.getElementById('sort-by').addEventListener('change', function() {
        detailsPage = 1;
        renderDetailsTable();
    });
    
    document.getElementById('prev-page').addEventListener('click', function() {
        if (detailsPage > 1) {
            detailsPage--;
            renderDetailsTable();
        }
    });
    
    document.getElementById('next-page').addEventListener('click', function() {
        const totalPages = Math.ceil(filteredRecords.length / detailsPageSize) || 1;
        if (detailsPage < totalPages) {
            detailsPage++;
            renderDetailsTable();
        }
    });
}

// 导入功能相关变量
let importData = {
    file: null,
    workbook: null,
    sheetData: [],
    headers: [],
    mapping: {},
    validatedRecords: [],
    failedRecords: []
};

// 系统字段定义
const systemFields = {
    date: { name: '日期', required: true },
    amount: { name: '金额', required: true },
    type: { name: '类型', required: true },
    category: { name: '分类', required: true },
    remark: { name: '备注', required: false }
};

// 初始化导入功能
function initImportFeature() {
    const fileUploadArea = document.getElementById('file-upload-area');
    const fileInput = document.getElementById('import-file-input');
    
    // 点击上传区域触发文件选择
    fileUploadArea.addEventListener('click', function() {
        fileInput.click();
    });
    
    // 点击导入按钮
    document.getElementById('import-btn').addEventListener('click', openImportModal);
    
    // 文件选择处理
    fileInput.addEventListener('change', function(e) {
        if (e.target.files.length > 0) {
            handleFileSelect(e.target.files[0]);
        }
    });
    
    // 拖拽上传
    fileUploadArea.addEventListener('dragover', function(e) {
        e.preventDefault();
        fileUploadArea.classList.add('dragover');
    });
    
    fileUploadArea.addEventListener('dragleave', function(e) {
        e.preventDefault();
        fileUploadArea.classList.remove('dragover');
    });
    
    fileUploadArea.addEventListener('drop', function(e) {
        e.preventDefault();
        fileUploadArea.classList.remove('dragover');
        if (e.dataTransfer.files.length > 0) {
            handleFileSelect(e.dataTransfer.files[0]);
        }
    });
    
    // 导入弹窗按钮事件
    document.getElementById('close-import-modal').addEventListener('click', closeImportModal);
    document.getElementById('import-prev-btn').addEventListener('click', importPrevStep);
    document.getElementById('import-next-btn').addEventListener('click', importNextStep);
    document.getElementById('import-confirm-btn').addEventListener('click', confirmImport);
    document.getElementById('import-close-btn').addEventListener('click', closeImportModal);
}

// 处理文件选择
function handleFileSelect(file) {
    // 验证文件类型
    const validTypes = ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel'];
    const validExtensions = ['.xlsx', '.xls'];
    const fileExtension = '.' + file.name.split('.').pop().toLowerCase();
    
    if (!validExtensions.includes(fileExtension)) {
        alert('请选择有效的Excel文件（.xlsx 或 .xls）');
        return;
    }
    
    importData.file = file;
    
    // 显示文件信息
    const fileInfo = document.getElementById('file-info');
    const fileName = fileInfo.querySelector('.file-name') || document.createElement('span');
    fileName.className = 'file-name';
    fileName.textContent = file.name;
    
    const fileSize = fileInfo.querySelector('.file-size') || document.createElement('span');
    fileSize.className = 'file-size';
    fileSize.textContent = formatFileSize(file.size);
    
    if (!fileInfo.contains(fileName)) fileInfo.appendChild(fileName);
    if (!fileInfo.contains(fileSize)) fileInfo.appendChild(fileSize);
    fileInfo.style.display = 'flex';
    
    // 启用下一步按钮
    document.getElementById('import-next-btn').disabled = false;
    
    // 读取文件
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            importData.workbook = XLSX.read(e.target.result, { type: 'array' });
            parseExcelData();
        } catch (error) {
            alert('文件读取失败：' + error.message);
        }
    };
    reader.readAsArrayBuffer(file);
}

// 格式化文件大小
function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

// 解析Excel数据
function parseExcelData() {
    const sheetName = importData.workbook.SheetNames[0];
    const sheet = importData.workbook.Sheets[sheetName];
    const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    
    if (jsonData.length < 2) {
        alert('Excel文件数据为空或格式不正确');
        return;
    }
    
    importData.headers = jsonData[0].map(h => String(h).trim());
    importData.sheetData = jsonData.slice(1).filter(row => row.some(cell => cell !== undefined && cell !== null && cell !== ''));
    
    // 自动匹配字段映射
    autoMatchFields();
}

// 自动匹配字段
function autoMatchFields() {
    importData.mapping = {};
    
    const fieldNames = Object.values(systemFields).map(f => f.name);
    
    importData.headers.forEach((header, index) => {
        const lowerHeader = header.toLowerCase();
        
        // 精确匹配
        if (lowerHeader.includes('日期') || lowerHeader.includes('date')) {
            importData.mapping.date = index;
        } else if (lowerHeader.includes('金额') || lowerHeader.includes('amount')) {
            importData.mapping.amount = index;
        } else if (lowerHeader.includes('类型') || lowerHeader.includes('type')) {
            importData.mapping.type = index;
        } else if (lowerHeader.includes('分类') || lowerHeader.includes('category')) {
            importData.mapping.category = index;
        } else if (lowerHeader.includes('备注') || lowerHeader.includes('remark') || lowerHeader.includes('说明')) {
            importData.mapping.remark = index;
        }
    });
}

// 更新步骤指示器
function updateImportSteps(currentStep) {
    const steps = document.querySelectorAll('.step');
    const stepContents = document.querySelectorAll('.import-step-content');
    
    steps.forEach((step, index) => {
        const stepNum = index + 1;
        step.classList.remove('active', 'completed');
        
        if (stepNum < currentStep) {
            step.classList.add('completed');
        } else if (stepNum === currentStep) {
            step.classList.add('active');
        }
    });
    
    stepContents.forEach((content, index) => {
        content.classList.remove('active');
        if (index + 1 === currentStep) {
            content.classList.add('active');
        }
    });
    
    // 更新按钮状态
    const prevBtn = document.getElementById('import-prev-btn');
    const nextBtn = document.getElementById('import-next-btn');
    const confirmBtn = document.getElementById('import-confirm-btn');
    const closeBtn = document.getElementById('import-close-btn');
    
    prevBtn.style.display = currentStep > 1 ? 'inline-block' : 'none';
    nextBtn.style.display = currentStep < 3 ? 'inline-block' : 'none';
    confirmBtn.style.display = currentStep === 3 ? 'inline-block' : 'none';
    closeBtn.style.display = currentStep === 3 ? 'inline-block' : 'none';
}

// 上一步
function importPrevStep() {
    const currentStep = getCurrentStep();
    if (currentStep > 1) {
        updateImportSteps(currentStep - 1);
    }
}

// 下一步
function importNextStep() {
    const currentStep = getCurrentStep();
    
    if (currentStep === 1) {
        // 从步骤1到步骤2，需要解析文件
        generateMappingConfig();
        updateImportSteps(2);
    } else if (currentStep === 2) {
        // 从步骤2到步骤3，需要验证数据
        if (validateImportData()) {
            updateImportSteps(3);
            showImportResult();
        }
    }
}

// 获取当前步骤
function getCurrentStep() {
    const steps = document.querySelectorAll('.step');
    for (let i = 0; i < steps.length; i++) {
        if (steps[i].classList.contains('active')) {
            return i + 1;
        }
    }
    return 1;
}

// 生成字段映射配置
function generateMappingConfig() {
    const configContainer = document.getElementById('mapping-config');
    configContainer.innerHTML = '';
    
    Object.entries(systemFields).forEach(([fieldKey, field]) => {
        const item = document.createElement('div');
        item.className = 'mapping-item';
        
        const label = document.createElement('label');
        label.textContent = field.name;
        if (field.required) {
            label.innerHTML += ' <span style="color: red;">*</span>';
        }
        
        const select = document.createElement('select');
        select.id = 'mapping-' + fieldKey;
        select.dataset.field = fieldKey;
        
        // 添加空选项
        const emptyOption = document.createElement('option');
        emptyOption.value = '';
        emptyOption.textContent = '-- 不选择 --';
        select.appendChild(emptyOption);
        
        // 添加Excel列选项
        importData.headers.forEach((header, index) => {
            const option = document.createElement('option');
            option.value = index;
            option.textContent = header || ('列' + (index + 1));
            
            if (importData.mapping[fieldKey] === index) {
                option.selected = true;
            }
            
            select.appendChild(option);
        });
        
        select.addEventListener('change', function() {
            importData.mapping[this.dataset.field] = this.value === '' ? null : parseInt(this.value);
            updatePreviewTable();
        });
        
        item.appendChild(label);
        item.appendChild(select);
        configContainer.appendChild(item);
    });
    
    updatePreviewTable();
}

// 更新预览表格
function updatePreviewTable() {
    const thead = document.getElementById('preview-table-head');
    const tbody = document.getElementById('preview-table-body');
    
    thead.innerHTML = '';
    tbody.innerHTML = '';
    
    // 表头行
    const headerRow = document.createElement('tr');
    Object.entries(systemFields).forEach(([fieldKey, field]) => {
        const th = document.createElement('th');
        th.textContent = field.name;
        headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    
    // 数据预览（前3条）
    const previewData = importData.sheetData.slice(0, 3);
    previewData.forEach(row => {
        const tr = document.createElement('tr');
        Object.entries(systemFields).forEach(([fieldKey]) => {
            const td = document.createElement('td');
            const colIndex = importData.mapping[fieldKey];
            td.textContent = colIndex !== null && colIndex !== undefined ? (row[colIndex] || '') : '';
            tr.appendChild(td);
        });
        tbody.appendChild(tr);
    });
}

// 验证导入数据
function validateImportData() {
    importData.validatedRecords = [];
    importData.failedRecords = [];
    
    // 检查必填字段映射
    const requiredFields = Object.entries(systemFields).filter(([_, f]) => f.required);
    for (const [fieldKey, field] of requiredFields) {
        if (importData.mapping[fieldKey] === null || importData.mapping[fieldKey] === undefined) {
            alert('请为必填字段"' + field.name + '"选择对应的Excel列');
            return false;
        }
    }
    
    // 验证每条数据
    importData.sheetData.forEach((row, index) => {
        const rowNum = index + 2; // Excel行号（从2开始，1是表头）
        const errors = [];
        
        // 获取日期
        const dateIndex = importData.mapping.date;
        const dateValue = dateIndex !== null && dateIndex !== undefined ? row[dateIndex] : null;
        
        // 验证日期
        if (!dateValue) {
            errors.push('日期为空');
        } else {
            const parsedDate = parseDate(dateValue);
            if (!parsedDate) {
                errors.push('日期格式无效');
            }
        }
        
        // 获取金额
        const amountIndex = importData.mapping.amount;
        const amountValue = amountIndex !== null && amountIndex !== undefined ? row[amountIndex] : null;
        
        // 验证金额
        if (!amountValue && amountValue !== 0) {
            errors.push('金额为空');
        } else {
            const parsedAmount = parseFloat(String(amountValue).replace(/[^0-9.-]/g, ''));
            if (isNaN(parsedAmount) || parsedAmount === 0) {
                errors.push('金额无效或等于0');
            }
        }
        
        // 获取类型
        const typeIndex = importData.mapping.type;
        const typeValue = typeIndex !== null && typeIndex !== undefined ? row[typeIndex] : null;
        
        // 验证并处理类型
        let finalType = 'expense';
        const parsedAmount = parseFloat(String(amountValue).replace(/[^0-9.-]/g, ''));
        
        if (typeValue) {
            const typeStr = String(typeValue).toLowerCase();
            if (typeStr.includes('收入') || typeStr.includes('入') || typeStr === 'income' || typeStr === 'i') {
                finalType = 'income';
            } else if (typeStr.includes('支出') || typeStr.includes('出') || typeStr === 'expense' || typeStr === 'e') {
                finalType = 'expense';
            } else {
                // 如果类型无效，根据金额正负确定类型
                finalType = parsedAmount > 0 ? 'income' : 'expense';
            }
        } else {
            // 如果类型为空，根据金额正负确定类型
            finalType = parsedAmount > 0 ? 'income' : 'expense';
        }
        
        // 获取分类
        const categoryIndex = importData.mapping.category;
        const categoryValue = categoryIndex !== null && categoryIndex !== undefined ? row[categoryIndex] : null;
        
        // 验证分类
        if (!categoryValue) {
            errors.push('分类为空');
        }
        
        // 获取备注
        const remarkIndex = importData.mapping.remark;
        const remarkValue = remarkIndex !== null && remarkIndex !== undefined ? row[remarkIndex] : null;
        
        if (errors.length > 0) {
            importData.failedRecords.push({
                rowNum,
                data: row,
                errors: errors.join('; ')
            });
        } else {
            const parsedDate = parseDate(dateValue);
            const parsedAmount = parseFloat(String(amountValue).replace(/[^0-9.-]/g, ''));
            // 根据金额正负确定类型
            const amountType = parsedAmount > 0 ? 'income' : 'expense';
            // 使用金额的绝对值
            const absAmount = Math.abs(parsedAmount).toFixed(2);
            
            importData.validatedRecords.push({
                id: Date.now().toString() + '_' + index,
                date: parsedDate,
                amount: absAmount,
                type: amountType,
                category: String(categoryValue).trim(),
                remark: remarkValue ? String(remarkValue).trim() : '',
                year: new Date(parsedDate).getFullYear(),
                month: new Date(parsedDate).getMonth() + 1
            });
        }
    });
    
    return true;
}

// 解析日期
function parseDate(value) {
    if (!value) return null;
    
    // 如果是数字（Excel日期序列号）
    if (typeof value === 'number') {
        const date = new Date((value - 25569) * 86400 * 1000);
        return formatDateToLocalString(date);
    }
    
    // 如果是字符串
    const strValue = String(value).trim();
    
    // 尝试各种日期格式
    const formats = [
        /^(\d{4})-(\d{1,2})-(\d{1,2})$/,           // 2024-01-01
        /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/,         // 2024/01/01
        /^(\d{4})年(\d{1,2})月(\d{1,2})日$/,        // 2024年1月1日
        /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/,         // 01/01/2024
        /^(\d{1,2})-(\d{1,2})-(\d{4})$/,           // 01-01-2024
    ];
    
    for (const format of formats) {
        const match = strValue.match(format);
        if (match) {
            let year, month, day;
            if (format === formats[0] || format === formats[1]) {
                year = parseInt(match[1]);
                month = parseInt(match[2]);
                day = parseInt(match[3]);
            } else if (format === formats[2]) {
                year = parseInt(match[1]);
                month = parseInt(match[2]);
                day = parseInt(match[3]);
            } else {
                month = parseInt(match[1]);
                day = parseInt(match[2]);
                year = parseInt(match[3]);
            }
            
            const date = new Date(year, month - 1, day);
            if (!isNaN(date.getTime())) {
                return formatDateToLocalString(date);
            }
        }
    }
    
    // 尝试直接解析
    const date = new Date(strValue);
    if (!isNaN(date.getTime())) {
        return formatDateToLocalString(date);
    }
    
    return null;
}

// 将日期转换为本地日期字符串（YYYY-MM-DD），避免时区转换导致日期偏移
function formatDateToLocalString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

// 显示导入结果
function showImportResult() {
    const successCount = document.getElementById('import-success-count');
    const failCount = document.getElementById('import-fail-count');
    const failList = document.getElementById('import-fail-list');
    const failBody = document.getElementById('fail-records-body');
    
    successCount.textContent = importData.validatedRecords.length;
    failCount.textContent = importData.failedRecords.length;
    
    if (importData.failedRecords.length > 0) {
        failList.style.display = 'block';
        failBody.innerHTML = '';
        
        importData.failedRecords.forEach(record => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${record.rowNum}</td>
                <td>${record.data.slice(0, 5).join(', ')}...</td>
                <td style="color: #e74c3c;">${record.errors}</td>
            `;
            failBody.appendChild(tr);
        });
    } else {
        failList.style.display = 'none';
    }
}

// 确认导入
function confirmImport() {
    if (importData.validatedRecords.length === 0) {
        alert('没有可导入的数据');
        return;
    }
    
    // 保存记录
    const records = getRecords();
    importData.validatedRecords.forEach(record => {
        records.push(record);
    });
    saveRecords(records);
    
    // 创建账本
    importData.validatedRecords.forEach(record => {
        ensureLedgersExist(record.year, record.month);
    });
    
    // 更新显示
    updateStats();
    updateCharts();
    
    alert('成功导入 ' + importData.validatedRecords.length + ' 条记录！');
    closeImportModal();
}

// 打开导入弹窗
function openImportModal() {
    const modal = document.getElementById('import-modal');
    modal.style.display = 'flex';
    
    // 重置状态
    resetImportState();
    updateImportSteps(1);
}

// 关闭导入弹窗
function closeImportModal() {
    const modal = document.getElementById('import-modal');
    modal.style.display = 'none';
    
    // 重置状态
    resetImportState();
}

// 重置导入状态
function resetImportState() {
    importData = {
        file: null,
        workbook: null,
        sheetData: [],
        headers: [],
        mapping: {},
        validatedRecords: [],
        failedRecords: []
    };
    
    document.getElementById('file-info').style.display = 'none';
    document.getElementById('import-file-input').value = '';
    document.getElementById('import-next-btn').disabled = true;
}

// 自动清理空账本
function autoCleanEmptyLedgers() {
    try {
        console.log('开始自动清理空账本...');
        const records = getRecords();
        const ledgers = getLedgers();
        const deletedLedgers = [];
        
        // 遍历所有年份账本
        Object.keys(ledgers).forEach(yearStr => {
            const year = parseInt(yearStr);
            const yearLedger = ledgers[year];
            
            // 遍历所有月份账本
            Object.keys(yearLedger.months).forEach(monthStr => {
                const month = parseInt(monthStr);
                
                // 检查该年月是否有账单记录
                const hasRecords = records.some(record => 
                    record.year === year && record.month === month
                );
                
                if (!hasRecords) {
                    // 标记为待删除
                    deletedLedgers.push({ year, month });
                    // 删除月份账本
                    delete yearLedger.months[month];
                    console.log(`删除空账本: ${year}年${month}月`);
                }
            });
            
            // 检查该年份是否还有其他月份账本
            if (Object.keys(yearLedger.months).length === 0) {
                delete ledgers[year];
                console.log(`删除空年账本: ${year}年`);
            }
        });
        
        // 保存更新后的账本数据
        if (deletedLedgers.length > 0) {
            saveLedgers(ledgers);
            console.log(`自动清理完成，共删除 ${deletedLedgers.length} 个空账本`);
        } else {
            console.log('没有空账本需要清理');
        }
    } catch (error) {
        console.error('自动清理空账本失败:', error);
    }
}

// 更新账单详情按钮状态
function updateBillDetailButtonStatus() {
    const billDetailBtn = document.getElementById('show-bill-details-btn');
    if (billDetailBtn) {
        if (selectedYearBook && selectedMonthBook) {
            // 已选择账本，启用按钮
            billDetailBtn.disabled = false;
            billDetailBtn.style.opacity = '1';
            billDetailBtn.style.cursor = 'pointer';
            billDetailBtn.title = '查看账单详情';
        } else {
            // 未选择账本，禁用按钮
            billDetailBtn.disabled = true;
            billDetailBtn.style.opacity = '0.5';
            billDetailBtn.style.cursor = 'not-allowed';
            billDetailBtn.title = '请先选择一个账本';
        }
    }
}

// 初始化应用
function initApp() {
    initDate();
    initCategories();
    loadCurrentMonth();
    
    document.getElementById('current-year-month').textContent = currentYear + '年' + currentMonth + '月';
    
    setupEventListeners();
    testLedgersData();
    
    // 自动清理空账本
    autoCleanEmptyLedgers();
    
    // 尝试选中当前月份账本
    const currentDate = new Date();
    const nowYear = currentDate.getFullYear();
    const nowMonth = currentDate.getMonth() + 1;
    
    // 检查当前月份账本是否存在
    const ledgers = getLedgers();
    const records = getRecords();
    const hasCurrentMonthRecords = records.some(record => 
        record.year === nowYear && record.month === nowMonth
    );
    
    if (hasCurrentMonthRecords && ledgers[nowYear] && ledgers[nowYear].months[nowMonth]) {
        // 当前月份账本存在，选中它
        selectMonthBook(nowYear, nowMonth);
    } else {
        // 当前月份账本不存在，设置为未选择状态
        selectedYearBook = null;
        selectedMonthBook = null;
        document.getElementById('current-bookmark').textContent = '当前：未选择';
        document.getElementById('current-year-month').textContent = '未选择';
    }
    
    initSidebarDropdown();
    initImportFeature();
    initBillDetailFeature();
    
    // 更新账单详情按钮状态
    updateBillDetailButtonStatus();
    
    updateStats();
    
    initPieChart();
    initMonthTrendChart();
    initYearTrendChart();
    updateCharts();
    
    showMainView();
}

// 启动应用
initApp();

// 账单详情功能
let billDetailCache = {
    data: null,
    year: null,
    month: null,
    timestamp: null,
    scrollPosition: 0
};

function initBillDetailFeature() {
    // 点击侧边栏账单详情按钮
    document.getElementById('show-bill-details-btn').addEventListener('click', function() {
        showBillDetailsPage();
    });
    
    // 编辑账单弹窗事件
    document.getElementById('close-edit-bill').addEventListener('click', closeEditBillModal);
    document.getElementById('cancel-edit-bill').addEventListener('click', closeEditBillModal);
    document.getElementById('save-edit-bill').addEventListener('click', saveBillEdit);
    
    // 编辑账单弹窗类型切换
    document.querySelectorAll('#edit-bill-form input[name="type"]').forEach(radio => {
        radio.addEventListener('change', function() {
            updateEditCategories(this.value);
        });
    });
    
    // 备注输入框事件
    const remarkInput = document.getElementById('edit-remark');
    // 移除聚焦/失焦事件，因为标签面板现在是常驻的
    
    // 点击编辑弹窗背景关闭
    document.getElementById('edit-bill-modal').addEventListener('click', function(e) {
        if (e.target === this) {
            closeEditBillModal();
        }
    });
    
    // 初始化批量修改功能
    initBatchEditFeature();
}

function showBillDetailsPage(onRendered) {
    const billDetailView = document.getElementById('bill-detail-view');
    const content = document.getElementById('bill-detail-view-content');
    
    // 使用保存的滚动位置，如果没有则使用当前window.scrollY
    const scrollPosition = billDetailCache.scrollPosition || window.scrollY;
    
    // 切换页面显示
    document.getElementById('main-view').style.display = 'none';
    document.getElementById('details-view').style.display = 'none';
    billDetailView.classList.add('active');
    
    // 强制恢复滚动位置（使用立即模式防止浏览器自动滚动到顶部）
    window.scrollTo({
        top: scrollPosition,
        behavior: 'instant'
    });
    
    // 显示加载状态
    content.innerHTML = `
        <div class="bill-detail-view-loading">
            <p>正在加载账单数据...</p>
        </div>
    `;
    
    // 获取当前选择的年月
    const targetYear = currentYear;
    const targetMonth = currentMonth;
    
    // 模拟异步加载
    setTimeout(() => {
        try {
            const records = getRecords();
            
            // 根据当前选择的年月过滤数据
            const filteredRecords = records.filter(record => {
                const recordYear = new Date(record.date).getFullYear();
                const recordMonth = new Date(record.date).getMonth() + 1;
                return recordYear === targetYear && recordMonth === targetMonth;
            });
            
            if (filteredRecords.length === 0) {
                content.innerHTML = `
                    <div class="bill-detail-view-error">
                        <p>暂无账单记录</p>
                        <p style="font-size: 0.9rem; color: #6c757d;">请尝试选择其他月份查看账单</p>
                        <button onclick="closeBillDetailPage()" class="bill-detail-view-back-btn">返回主页面</button>
                    </div>
                `;
                return;
            }
            
            renderBillListToPage(filteredRecords, targetYear, targetMonth);
            
            // 渲染完成后再次强制恢复滚动位置并调用回调
            window.scrollTo({
                top: scrollPosition,
                behavior: 'instant'
            });
            
            // 重置保存的滚动位置
            billDetailCache.scrollPosition = 0;
            
            if (onRendered && typeof onRendered === 'function') {
                onRendered();
            }
        } catch (error) {
            content.innerHTML = `
                <div class="bill-detail-view-error">
                    <p>数据加载失败</p>
                    <p style="font-size: 0.9rem;">${error.message}</p>
                    <button onclick="showBillDetailsPage()" class="bill-detail-view-back-btn">重试</button>
                </div>
            `;
        }
    }, 100);
}

function closeBillDetailPage() {
    const billDetailView = document.getElementById('bill-detail-view');
    
    // 隐藏账单详情页面
    billDetailView.classList.remove('active');
    billDetailView.style.display = 'none';
    
    // 显示主页面
    document.getElementById('main-view').style.display = 'block';
}

function renderBillListToPage(records, year, month) {
    const content = document.getElementById('bill-detail-view-content');
    
    // 计算收支统计
    const income = records.filter(r => r.type === 'income').reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const expense = records.filter(r => r.type === 'expense').reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const balance = income - expense;
    
    // 按日期倒序排列
    const sortedRecords = [...records].sort((a, b) => new Date(b.date) - new Date(a.date));
    
    // 按日期分组
    const groupedByDate = {};
    sortedRecords.forEach(record => {
        const date = record.date;
        if (!groupedByDate[date]) {
            groupedByDate[date] = [];
        }
        groupedByDate[date].push(record);
    });
    
    // 生成账单列表
    let html = `
        <div class="bill-detail-view-section">
            <h4>${year}年${month}月账单统计</h4>
            <div class="bill-detail-view-row">
                <span class="bill-detail-view-label">收入</span>
                <span class="bill-detail-view-value income">+¥${income.toFixed(2)}</span>
            </div>
            <div class="bill-detail-view-row">
                <span class="bill-detail-view-label">支出</span>
                <span class="bill-detail-view-value expense">-¥${expense.toFixed(2)}</span>
            </div>
            <div class="bill-detail-view-row">
                <span class="bill-detail-view-label">结余</span>
                <span class="bill-detail-view-value ${balance >= 0 ? 'income' : 'expense'}">¥${balance.toFixed(2)}</span>
            </div>
            <div class="bill-detail-view-row">
                <span class="bill-detail-view-label">记录数</span>
                <span class="bill-detail-view-value">${records.length} 条</span>
            </div>
        </div>
    `;
    
    html += '<div class="bill-detail-view-section">';
    html += '<h4>账单明细</h4>';
    
    if (records.length > 0) {
        html += `
            <div class="bill-list-header">
                <span class="bill-list-count">共 ${records.length} 条记录</span>
                <div class="bill-list-actions">
                    <button class="batch-edit-btn" onclick="enterBatchEditMode()">批量修改</button>
                    <button class="batch-edit-confirm-btn" style="display: none;" onclick="openBatchEditModal()">修改</button>
                    <button class="batch-edit-cancel-btn" style="display: none;" onclick="exitBatchEditMode()">取消</button>
                    <button class="delete-all-btn" onclick="confirmDeleteAllBillsInPage(${year}, ${month})">删除全部账单</button>
                </div>
            </div>
        `;
    }
    
    // 按日期分组生成账单列表
    Object.keys(groupedByDate).forEach(date => {
        const dateRecords = groupedByDate[date];
        
        html += `
            <div class="bill-date-group">
                <div class="bill-date-header">${date}</div>
                <div class="bill-list bill-list-grid">
        `;
        
        dateRecords.forEach((record) => {
            const typeText = record.type === 'income' ? '收入' : '支出';
            const typeClass = record.type === 'income' ? 'income' : 'expense';
            const amountPrefix = record.type === 'income' ? '+' : '-';
            const remarkText = record.remark || '';
            
            html += `
                <div class="bill-item" data-id="${record.id}">
                    <input type="checkbox" class="bill-item-checkbox" style="display: none;" onchange="toggleBillSelection('${record.id}', this)">
                    <div class="bill-item-content">
                        <div class="bill-item-category">${record.category}</div>
                        <div class="bill-item-amount ${typeClass}">${amountPrefix}¥${parseFloat(record.amount).toFixed(2)}</div>
                        ${remarkText ? '<div class="bill-item-remark">' + remarkText + '</div>' : ''}
                    </div>
                    <div class="bill-item-actions">
                        <button class="bill-action-btn edit" onclick="editBillRecordInPage('${record.id}')" title="编辑">✏️</button>
                        <button class="bill-action-btn delete" onclick="confirmDeleteBillRecordInPage('${record.id}')" title="删除">🗑️</button>
                    </div>
                </div>
            `;
        });
        
        html += '</div></div>';
    });
    
    html += '</div>';
    
    content.innerHTML = html;
}

function openBillDetailPage(recordId) {
    const content = document.getElementById('bill-detail-view-content');
    
    // 显示加载状态
    content.innerHTML = `
        <div class="bill-detail-view-loading">
            <p>正在加载账单详情...</p>
        </div>
    `;
    
    // 确保在100ms内显示
    setTimeout(() => {
        try {
            const records = getRecords();
            const record = records.find(r => r.id === recordId);
            
            if (!record) {
                content.innerHTML = `
                    <div class="bill-detail-view-error">
                        <p>未找到该账单记录</p>
                        <button onclick="showBillDetailsPage()" class="bill-detail-view-back-btn">返回列表</button>
                    </div>
                `;
                return;
            }
            
            renderBillDetailToPage(record);
        } catch (error) {
            content.innerHTML = `
                <div class="bill-detail-view-error">
                    <p>数据加载失败</p>
                    <p style="font-size: 0.9rem;">${error.message}</p>
                    <button onclick="showBillDetailsPage()" class="bill-detail-view-back-btn">返回列表</button>
                </div>
            `;
        }
    }, 100);
}

function renderBillDetailToPage(record) {
    const content = document.getElementById('bill-detail-view-content');
    
    const typeText = record.type === 'income' ? '收入' : '支出';
    const typeClass = record.type === 'income' ? 'income' : 'expense';
    const amountPrefix = record.type === 'income' ? '+' : '-';
    const remarkText = record.remark || '无';
    const recordYear = new Date(record.date).getFullYear();
    const recordMonth = new Date(record.date).getMonth() + 1;
    
    content.innerHTML = `
        <div class="bill-detail-view-section">
            <h4>基本信息</h4>
            <div class="bill-detail-view-row">
                <span class="bill-detail-view-label">账单编号</span>
                <span class="bill-detail-view-value" style="font-size: 0.85rem; word-break: break-all;">${record.id}</span>
            </div>
            <div class="bill-detail-view-row">
                <span class="bill-detail-view-label">日期</span>
                <span class="bill-detail-view-value">${record.date}</span>
            </div>
            <div class="bill-detail-view-row">
                <span class="bill-detail-view-label">类型</span>
                <span class="bill-detail-view-value ${typeClass}">${typeText}</span>
            </div>
            <div class="bill-detail-view-row">
                <span class="bill-detail-view-label">分类</span>
                <span class="bill-detail-view-value">${record.category}</span>
            </div>
        </div>
        
        <div class="bill-detail-view-section">
            <h4>金额信息</h4>
            <div class="bill-detail-view-total">
                <span class="bill-detail-view-total-label">金额</span>
                <span class="bill-detail-view-total-value ${typeClass}">${amountPrefix}¥${parseFloat(record.amount).toFixed(2)}</span>
            </div>
        </div>
        
        <div class="bill-detail-view-section">
            <h4>备注信息</h4>
            <div class="bill-detail-view-row">
                <span class="bill-detail-view-value remark">${remarkText}</span>
            </div>
        </div>
        
        <div class="bill-detail-view-section">
            <h4>系统信息</h4>
            <div class="bill-detail-view-row">
                <span class="bill-detail-view-label">创建时间</span>
                <span class="bill-detail-view-value">${new Date(parseInt(record.id)).toLocaleString()}</span>
            </div>
            <div class="bill-detail-view-row">
                <span class="bill-detail-view-label">所属账本</span>
                <span class="bill-detail-view-value">${recordYear}年${recordMonth}月</span>
            </div>
        </div>
        
        <div style="display: flex; gap: 10px; margin-top: 20px;">
            <button onclick="showBillDetailsPage()" class="bill-detail-view-back-btn" style="flex: 1;">返回列表</button>
            <button onclick="editBillRecordInPage('${record.id}')" class="submit-btn" style="flex: 1;">编辑账单</button>
        </div>
    `;
}

function confirmDeleteBillRecordInPage(recordId) {
    const records = getRecords();
    const record = records.find(r => r.id === recordId);
    
    if (!record) {
        alert('未找到该账单记录');
        return;
    }
    
    const confirmed = confirm('确定要删除这条账单记录吗？\n\n日期：' + record.date + '\n分类：' + record.category + '\n金额：¥' + parseFloat(record.amount).toFixed(2) + '\n\n此操作不可撤销。');
    
    if (confirmed) {
        deleteBillRecordInPage(recordId);
    }
}

function deleteBillRecordInPage(recordId) {
    const billDetailView = document.getElementById('bill-detail-view');
    
    const records = getRecords();
    const recordToDelete = records.find(r => r.id === recordId);
    const filteredRecords = records.filter(r => r.id !== recordId);
    
    saveRecords(filteredRecords);
    
    // 清除账单详情缓存
    billDetailCache = {
        data: null,
        year: null,
        month: null,
        timestamp: null
    };
    
    // 检查并删除空账本
    if (recordToDelete) {
        checkAndDeleteEmptyLedger(recordToDelete.year, recordToDelete.month);
    }
    
    // 更新统计数据和图表
    updateStats();
    updateCharts();
    
    // 刷新账单列表（showBillDetailsPage内部会恢复滚动位置）
    showBillDetailsPage();
}

function confirmDeleteAllBillsInPage(year, month) {
    const records = getRecords();
    const monthRecords = records.filter(record => 
        record.year === year && record.month === month
    );
    
    if (monthRecords.length === 0) {
        alert('该月账本中没有账单记录');
        return;
    }
    
    const confirmed = confirm('确定要删除该月账本中的所有账单吗？\n\n当前共有 ' + monthRecords.length + ' 条记录\n\n此操作不可撤销');
    
    if (confirmed) {
        deleteAllBillsInPage(year, month);
    }
}

function deleteAllBillsInPage(year, month) {
    try {
        const records = getRecords();
        const filteredRecords = records.filter(record => 
            !(record.year === year && record.month === month)
        );
        
        saveRecords(filteredRecords);
        
        // 清除账单详情缓存
        billDetailCache = {
            data: null,
            year: null,
            month: null,
            timestamp: null
        };
        
        // 检查并删除空账本
        checkAndDeleteEmptyLedger(year, month);
        
        // 更新统计数据和图表
        updateStats();
        updateCharts();
        
        // 返回主页面
        closeBillDetailPage();
        
        // 显示操作成功的反馈提示
        alert('已成功删除该月账本中的所有账单');
    } catch (error) {
        console.error('删除全部账单失败:', error);
        alert('删除失败，请稍后重试');
    }
}

function editBillRecordInPage(recordId) {
    // 保存当前滚动位置，以便在保存编辑后恢复
    billDetailCache.scrollPosition = window.scrollY;
    
    const records = getRecords();
    const record = records.find(r => r.id === recordId);
    
    if (!record) {
        alert('未找到该账单记录');
        return;
    }
    
    // 填充表单数据
    document.getElementById('edit-record-id').value = record.id;
    document.getElementById('edit-date').value = record.date;
    // 确保金额显示为正值，无论交易类型
    document.getElementById('edit-amount').value = record.amount;
    document.getElementById('edit-remark').value = record.remark || '';
    
    // 设置类型
    document.querySelector('#edit-bill-form input[name="type"][value="' + record.type + '"]').checked = true;
    
    // 更新分类选项
    updateEditCategories(record.type, record.category);
    
    // 渲染标签按钮
    renderRemarkTags();
    
    // 显示编辑弹窗
    document.getElementById('edit-bill-modal').style.display = 'flex';
    
    // 重置错误状态
    clearEditAmountError();
    
    // 添加金额输入事件监听（与记一笔功能保持一致）
    setupEditAmountInputListener();
    
    // 分类筛选按钮已隐藏
    // // 绑定分类筛选事件（双向关联：选择分类时筛选备注）
    // const categoryFilter = document.getElementById('remark-category-filter');
    // if (categoryFilter) {
    //     categoryFilter.onchange = function() {
    //         renderRemarkTags();
    //     };
    // }
}

// 渲染备注标签面板
function renderRemarkTags() {
    // 先进行数据迁移
    migrateRemarkHistory();
    
    const tagsPanel = document.getElementById('tags-panel');
    const tagsPanelList = document.getElementById('tags-panel-list');
    
    // 清空现有标签
    tagsPanelList.innerHTML = '';
    
    // 如果没有历史备注记录，显示空状态
    if (remarkHistory.length === 0) {
        const emptyState = document.createElement('div');
        emptyState.style.cssText = 'text-align: center; color: #6c757d; font-size: 12px; padding: 20px 0;';
        emptyState.textContent = '暂无备注标签';
        tagsPanelList.appendChild(emptyState);
        return;
    }
    
    // 添加过渡动画（开始时隐藏）
    tagsPanelList.style.opacity = '0';
    tagsPanelList.style.transform = 'translateY(10px)';
    tagsPanelList.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
    
    // 使用历史备注记录生成标签按钮
    remarkHistory.forEach((remarkItem, index) => {
        const text = typeof remarkItem === 'string' ? remarkItem : remarkItem.text;
        const count = typeof remarkItem === 'string' ? 1 : remarkItem.count;
        const boundCategories = getCategoriesByRemark(text);
        
        const tagBtn = document.createElement('div');
        tagBtn.className = 'remark-tag';
        
        // 标签内容容器
        const tagContent = document.createElement('div');
        tagContent.className = 'tag-content';
        tagContent.style.cssText = 'flex: 1; display: flex; flex-direction: column; cursor: pointer; min-width: 0;';
        
        // 标签文本
        const tagText = document.createElement('span');
        tagText.className = 'tag-text';
        tagText.textContent = text;
        tagContent.appendChild(tagText);
        
        // 分类和次数指示器
        const metaInfo = document.createElement('div');
        metaInfo.style.cssText = 'font-size: 10px; color: #999; margin-top: 2px; display: flex; gap: 6px; flex-wrap: wrap;';
        
        // 多分类指示器
        if (boundCategories.length > 0) {
            boundCategories.forEach((cat, catIndex) => {
                const categoryIndicator = document.createElement('span');
                categoryIndicator.className = 'tag-category';
                categoryIndicator.textContent = cat;
                categoryIndicator.style.cssText = `
                    color: #3498db;
                    ${catIndex > 0 ? 'margin-left: 4px;' : ''}
                `;
                
                // 多个分类时添加分隔符
                if (catIndex > 0) {
                    const separator = document.createElement('span');
                    separator.textContent = '·';
                    separator.style.cssText = 'color: #ddd; margin-right: 2px;';
                    metaInfo.appendChild(separator);
                }
                
                metaInfo.appendChild(categoryIndicator);
            });
            
            // 多分类提示（超过2个分类时显示）
            if (boundCategories.length > 2) {
                const moreIndicator = document.createElement('span');
                moreIndicator.textContent = `+${boundCategories.length - 2}`;
                moreIndicator.style.cssText = 'color: #999; font-size: 9px;';
                metaInfo.appendChild(moreIndicator);
            }
        }
        
        // 使用次数指示器
        if (count > 1) {
            const countIndicator = document.createElement('span');
            countIndicator.className = 'tag-count';
            countIndicator.textContent = count + '次';
            countIndicator.style.cssText = 'color: #999; margin-left: 4px;';
            metaInfo.appendChild(countIndicator);
        }
        
        if (metaInfo.children.length > 0) {
            tagContent.appendChild(metaInfo);
        }
        
        tagBtn.appendChild(tagContent);
        
        // 操作按钮容器
        const actionsContainer = document.createElement('div');
        actionsContainer.className = 'tag-actions';
        actionsContainer.style.cssText = 'display: flex; gap: 4px; flex-shrink: 0;';
        
        // 绑定分类按钮
        const bindBtn = document.createElement('span');
        bindBtn.className = 'tag-bind';
        bindBtn.textContent = '⚙';
        bindBtn.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: center;
            width: 18px;
            height: 18px;
            font-size: 11px;
            color: #999;
            background-color: transparent;
            border-radius: 50%;
            cursor: pointer;
            transition: all 0.15s ease;
            opacity: 0;
        `;
        bindBtn.onclick = function(e) {
            e.stopPropagation();
            showBindCategoryDialog(text, index);
        };
        actionsContainer.appendChild(bindBtn);
        
        // 删除按钮
        const deleteBtn = document.createElement('span');
        deleteBtn.className = 'tag-delete';
        deleteBtn.textContent = '×';
        deleteBtn.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: center;
            width: 18px;
            height: 18px;
            font-size: 14px;
            font-weight: bold;
            color: #999;
            background-color: transparent;
            border-radius: 50%;
            cursor: pointer;
            transition: all 0.15s ease;
            opacity: 0;
        `;
        deleteBtn.onclick = function(e) {
            e.stopPropagation();
            deleteRemarkFromHistory(index);
        };
        actionsContainer.appendChild(deleteBtn);
        
        tagBtn.appendChild(actionsContainer);
        
        // 悬停时显示操作按钮
        tagBtn.onmouseenter = function() {
            bindBtn.style.opacity = '1';
            deleteBtn.style.opacity = '1';
        };
        tagBtn.onmouseleave = function() {
            bindBtn.style.opacity = '0';
            deleteBtn.style.opacity = '0';
        };
        
        // 点击标签填充内容（双向关联）
        tagContent.onclick = function(e) {
            e.stopPropagation();
            incrementRemarkUsage(index);
            addRemarkTagToInput(text);
            // 同步选中分类（双向关联：选择备注时自动选中关联分类）
            syncEditCategorySelection(text);
            // 重新渲染以更新排序
            renderRemarkTags();
            renderAddRemarkTags();
            renderBatchRemarkTags();
        };
        
        tagsPanelList.appendChild(tagBtn);
    });
    
    // 启用过渡动画
    setTimeout(() => {
        tagsPanelList.style.opacity = '1';
        tagsPanelList.style.transform = 'translateY(0)';
    }, 10);
}

// 编辑备注项
function editRemarkItem(index) {
    if (index < 0 || index >= remarkHistory.length) return;
    
    const remarkItem = remarkHistory[index];
    const currentText = typeof remarkItem === 'string' ? remarkItem : remarkItem.text;
    
    // 创建编辑弹窗
    const editModal = document.createElement('div');
    editModal.className = 'remark-edit-modal';
    editModal.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background-color: rgba(0, 0, 0, 0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 10001;
    `;
    
    editModal.innerHTML = `
        <div style="
            background: white;
            padding: 25px;
            border-radius: 10px;
            width: 90%;
            max-width: 400px;
            box-shadow: 0 5px 15px rgba(0, 0, 0, 0.3);
        ">
            <h3 style="margin: 0 0 15px 0; color: #2c3e50; font-size: 16px;">编辑备注</h3>
            <textarea id="remark-edit-input" style="
                width: 100%;
                padding: 12px;
                border: 1px solid #ddd;
                border-radius: 6px;
                font-size: 14px;
                resize: none;
                box-sizing: border-box;
                min-height: 80px;
                font-family: inherit;
            ">${currentText}</textarea>
            <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 15px;">
                <button id="remark-edit-cancel" style="
                    padding: 8px 16px;
                    border: none;
                    border-radius: 4px;
                    background-color: #95a5a6;
                    color: white;
                    cursor: pointer;
                    font-size: 14px;
                ">取消</button>
                <button id="remark-edit-save" style="
                    padding: 8px 16px;
                    border: none;
                    border-radius: 4px;
                    background-color: #3498db;
                    color: white;
                    cursor: pointer;
                    font-size: 14px;
                ">保存</button>
            </div>
        </div>
    `;
    
    document.body.appendChild(editModal);
    
    const input = editModal.querySelector('#remark-edit-input');
    const cancelBtn = editModal.querySelector('#remark-edit-cancel');
    const saveBtn = editModal.querySelector('#remark-edit-save');
    
    // 自动聚焦
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    
    // 取消按钮
    cancelBtn.onclick = function() {
        document.body.removeChild(editModal);
    };
    
    // 点击背景关闭
    editModal.onclick = function(e) {
        if (e.target === editModal) {
            document.body.removeChild(editModal);
        }
    };
    
    // 保存按钮
    saveBtn.onclick = function() {
        const newText = input.value.trim();
        
        if (!newText) {
            alert('备注内容不能为空');
            return;
        }
        
        if (newText === currentText) {
            document.body.removeChild(editModal);
            return;
        }
        
        // 检查新内容是否已存在
        const existsIndex = remarkHistory.findIndex((item, i) => {
            if (i === index) return false;
            const itemText = typeof item === 'string' ? item : item.text;
            return itemText === newText;
        });
        
        if (existsIndex !== -1) {
            alert('该备注内容已存在');
            return;
        }
        
        // 更新备注
        if (typeof remarkHistory[index] === 'string') {
            remarkHistory[index] = newText;
        } else {
            remarkHistory[index].text = newText;
        }
        
        sortRemarkHistoryByFrequency();
        saveRemarkHistory();
        
        // 重新渲染所有面板
        renderRemarkTags();
        renderAddRemarkTags();
        renderBatchRemarkTags();
        
        document.body.removeChild(editModal);
    };
}

// 删除指定的备注历史
function deleteRemarkFromHistory(index) {
    if (index >= 0 && index < remarkHistory.length) {
        const remarkItem = remarkHistory[index];
        const text = typeof remarkItem === 'string' ? remarkItem : remarkItem.text;
        const confirmed = confirm('确定要删除该备注标签吗？\n\n内容：' + text + '\n\n删除后可通过输入新备注重新添加。');
        
        if (confirmed) {
            remarkHistory.splice(index, 1);
            saveRemarkHistory();
            renderRemarkTags();
            renderAddRemarkTags();
            renderBatchRemarkTags();
        }
    }
}

// 添加标签到备注输入框
function addRemarkTagToInput(tagText) {
    const remarkInput = document.getElementById('edit-remark');
    const currentValue = remarkInput.value.trim();
    
    if (currentValue) {
        remarkInput.value = currentValue + ' ' + tagText;
    } else {
        remarkInput.value = tagText;
    }
    
    // 聚焦到输入框
    remarkInput.focus();
}

// 渲染记一笔弹窗的备注标签面板
// 参数：selectedCategory - 选中的分类，为空则自动获取当前分类选择框的值
function renderAddRemarkTags(selectedCategory = null) {
    // 先进行数据迁移
    migrateRemarkHistory();
    
    const tagsPanel = document.getElementById('add-tags-panel');
    const tagsPanelList = document.getElementById('add-tags-panel-list');
    const categoryFilter = document.getElementById('add-remark-category-filter');
    const categorySelect = document.getElementById('category');
    
    // 如果没有传入分类参数，则自动获取当前分类选择框的值
    if (selectedCategory === null) {
        selectedCategory = categorySelect ? categorySelect.value : '';
    }
    
    // 同步分类筛选下拉框选项（筛选按钮已隐藏，保留代码以便未来可能需要恢复）
    syncCategoryFilterOptions(categoryFilter);
    
    // 清空现有标签
    tagsPanelList.innerHTML = '';
    
    // 根据是否选择分类来筛选备注
    let filteredRemarks;
    if (selectedCategory) {
        // 选择分类后，只显示与该分类绑定的备注
        const boundRemarks = getRemarksByCategory(selectedCategory);
        filteredRemarks = boundRemarks.map(text => ({
            text: text,
            index: remarkHistory.findIndex(r => (typeof r === 'string' ? r : r.text) === text)
        })).filter(item => item.index !== -1);
    } else {
        // 未选择分类时，显示全部备注
        filteredRemarks = remarkHistory.map((item, index) => ({
            text: typeof item === 'string' ? item : item.text,
            index: remarkHistory.findIndex(r => (typeof r === 'string' ? r : r.text) === (typeof item === 'string' ? item : item.text))
        }));
    }
    
    // 如果没有历史备注记录或筛选结果为空，显示空状态
    if (filteredRemarks.length === 0) {
        const emptyState = document.createElement('div');
        emptyState.style.cssText = 'text-align: center; color: #6c757d; font-size: 12px; padding: 20px 0;';
        emptyState.textContent = selectedCategory ? '该分类暂无关联备注' : '暂无备注标签';
        tagsPanelList.appendChild(emptyState);
        return;
    }
    
    // 使用筛选后的备注记录生成标签按钮
    filteredRemarks.forEach((remarkData) => {
        const text = remarkData.text;
        const index = remarkData.index;
        const item = remarkHistory[index];
        const count = item ? (typeof item === 'string' ? 1 : item.count) : 1;
        const boundCategories = getCategoriesByRemark(text);
        
        const tagBtn = document.createElement('div');
        tagBtn.className = 'remark-tag';
        
        // 标签内容容器
        const tagContent = document.createElement('div');
        tagContent.className = 'tag-content';
        tagContent.style.cssText = 'flex: 1; display: flex; flex-direction: column; cursor: pointer; min-width: 0;';
        
        // 标签文本
        const tagText = document.createElement('span');
        tagText.className = 'tag-text';
        tagText.textContent = text;
        tagContent.appendChild(tagText);
        
        // 分类和次数指示器
        const metaInfo = document.createElement('div');
        metaInfo.style.cssText = 'font-size: 10px; color: #999; margin-top: 2px; display: flex; gap: 6px; flex-wrap: wrap;';
        
        // 多分类指示器
        if (boundCategories.length > 0) {
            boundCategories.forEach(cat => {
                const categoryIndicator = document.createElement('span');
                categoryIndicator.className = 'tag-category';
                categoryIndicator.textContent = cat;
                categoryIndicator.style.cssText = 'color: #3498db;';
                metaInfo.appendChild(categoryIndicator);
            });
        }
        
        // 使用次数指示器
        if (count > 1) {
            const countIndicator = document.createElement('span');
            countIndicator.className = 'tag-count';
            countIndicator.textContent = count + '次';
            metaInfo.appendChild(countIndicator);
        }
        
        if (metaInfo.children.length > 0) {
            tagContent.appendChild(metaInfo);
        }
        
        tagBtn.appendChild(tagContent);
        
        // 操作按钮容器
        const actionsContainer = document.createElement('div');
        actionsContainer.className = 'tag-actions';
        actionsContainer.style.cssText = 'display: flex; gap: 4px; flex-shrink: 0;';
        
        // 绑定分类按钮
        const bindBtn = document.createElement('span');
        bindBtn.className = 'tag-bind';
        bindBtn.textContent = '⚙';
        bindBtn.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: center;
            width: 18px;
            height: 18px;
            font-size: 11px;
            color: #999;
            background-color: transparent;
            border-radius: 50%;
            cursor: pointer;
            transition: all 0.15s ease;
            opacity: 0;
        `;
        bindBtn.onclick = function(e) {
            e.stopPropagation();
            showBindCategoryDialog(text, index);
        };
        actionsContainer.appendChild(bindBtn);
        
        // 删除按钮
        const deleteBtn = document.createElement('span');
        deleteBtn.className = 'tag-delete';
        deleteBtn.textContent = '×';
        deleteBtn.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: center;
            width: 18px;
            height: 18px;
            font-size: 14px;
            font-weight: bold;
            color: #999;
            background-color: transparent;
            border-radius: 50%;
            cursor: pointer;
            transition: all 0.15s ease;
            opacity: 0;
        `;
        deleteBtn.onclick = function(e) {
            e.stopPropagation();
            deleteAddRemarkFromHistory(index);
        };
        actionsContainer.appendChild(deleteBtn);
        
        tagBtn.appendChild(actionsContainer);
        
        // 悬停时显示操作按钮
        tagBtn.onmouseenter = function() {
            bindBtn.style.opacity = '1';
            deleteBtn.style.opacity = '1';
        };
        tagBtn.onmouseleave = function() {
            bindBtn.style.opacity = '0';
            deleteBtn.style.opacity = '0';
        };
        
        // 点击标签填充内容（双向关联）
        tagContent.onclick = function(e) {
            e.stopPropagation();
            incrementRemarkUsage(index);
            addRemarkTagToAddInput(text);
            // 同步选中分类（双向关联：选择备注时自动选中关联分类）
            syncCategorySelection(text);
            // 重新渲染以更新排序
            renderRemarkTags();
            renderAddRemarkTags();
            renderBatchRemarkTags();
        };
        
        tagsPanelList.appendChild(tagBtn);
    });
    
    // 添加过渡动画
    tagsPanelList.style.opacity = '0';
    setTimeout(() => {
        tagsPanelList.style.transition = 'opacity 0.2s ease';
        tagsPanelList.style.opacity = '1';
    }, 10);
}

// 同步分类筛选下拉框选项
function syncCategoryFilterOptions(filterSelect) {
    if (!filterSelect) return;
    
    const currentValue = filterSelect.value;
    const allCategories = getAllCategories();
    
    filterSelect.innerHTML = '<option value="">全部分类</option>';
    
    allCategories.forEach(cat => {
        const option = document.createElement('option');
        option.value = cat;
        option.textContent = cat;
        filterSelect.appendChild(option);
    });
    
    // 恢复之前选中的值
    if (currentValue && Array.from(filterSelect.options).some(opt => opt.value === currentValue)) {
        filterSelect.value = currentValue;
    }
}

// 获取所有分类（收入+支出）
function getAllCategories() {
    const allCats = [];
    for (const type in categories) {
        categories[type].forEach(cat => {
            if (!allCats.includes(cat)) {
                allCats.push(cat);
            }
        });
    }
    return allCats.sort();
}

// 同步分类选择（双向关联）- 记一笔弹窗
// 当选择备注时，自动选中其绑定的分类
function syncCategorySelection(remarkText) {
    const boundCategories = getCategoriesByRemark(remarkText);
    
    // 如果只有一个绑定分类，自动选中分类输入栏
    if (boundCategories.length === 1) {
        const categorySelect = document.getElementById('category');
        if (categorySelect) {
            // 查找并选中对应的分类选项
            const option = Array.from(categorySelect.options).find(opt => opt.value === boundCategories[0]);
            if (option) {
                option.selected = true;
            }
        }
    }
}

// 同步分类选择（双向关联）- 编辑账单弹窗
function syncEditCategorySelection(remarkText) {
    const boundCategories = getCategoriesByRemark(remarkText);
    
    // 如果只有一个绑定分类，自动选中分类输入栏
    if (boundCategories.length === 1) {
        const categorySelect = document.getElementById('edit-category');
        if (categorySelect) {
            // 查找并选中对应的分类选项
            const option = Array.from(categorySelect.options).find(opt => opt.value === boundCategories[0]);
            if (option) {
                option.selected = true;
            }
        }
    }
}

// 显示分类绑定对话框
function showBindCategoryDialog(remarkText, index) {
    const allCategories = getAllCategories();
    const currentBindings = getCategoriesByRemark(remarkText);
    
    const dialog = document.createElement('div');
    dialog.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background-color: rgba(0, 0, 0, 0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 10002;
    `;
    
    const content = document.createElement('div');
    content.style.cssText = `
        background: white;
        padding: 25px;
        border-radius: 10px;
        width: 90%;
        max-width: 350px;
        box-shadow: 0 5px 15px rgba(0, 0, 0, 0.3);
        max-height: 80vh;
        overflow-y: auto;
    `;
    
    content.innerHTML = `
        <h3 style="margin: 0 0 15px 0; color: #2c3e50; font-size: 16px;">绑定分类</h3>
        <p style="margin: 0 0 15px 0; color: #666; font-size: 13px;">备注：${remarkText}</p>
        <div style="max-height: 200px; overflow-y: auto; border: 1px solid #dee2e6; border-radius: 6px; padding: 10px;">
            ${allCategories.map(cat => `
                <label style="display: flex; align-items: center; padding: 8px 5px; cursor: pointer; border-bottom: 1px solid #f0f0f0;">
                    <input type="checkbox" value="${cat}" ${currentBindings.includes(cat) ? 'checked' : ''} 
                           style="margin-right: 10px; width: 16px; height: 16px;">
                    <span style="font-size: 14px; color: #333;">${cat}</span>
                </label>
            `).join('')}
        </div>
        <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px;">
            <button id="bind-cancel" style="
                padding: 8px 16px;
                border: none;
                border-radius: 4px;
                background-color: #95a5a6;
                color: white;
                cursor: pointer;
                font-size: 14px;
            ">取消</button>
            <button id="bind-save" style="
                padding: 8px 16px;
                border: none;
                border-radius: 4px;
                background-color: #3498db;
                color: white;
                cursor: pointer;
                font-size: 14px;
            ">保存</button>
        </div>
    `;
    
    dialog.appendChild(content);
    document.body.appendChild(dialog);
    
    const cancelBtn = content.querySelector('#bind-cancel');
    const saveBtn = content.querySelector('#bind-save');
    
    cancelBtn.onclick = function() {
        document.body.removeChild(dialog);
    };
    
    dialog.onclick = function(e) {
        if (e.target === dialog) {
            document.body.removeChild(dialog);
        }
    };
    
    saveBtn.onclick = function() {
        const checkedCategories = Array.from(content.querySelectorAll('input[type="checkbox"]:checked'))
            .map(cb => cb.value);
        
        // 更新绑定关系
        remarkCategoryBindings[remarkText] = checkedCategories;
        if (checkedCategories.length === 0) {
            delete remarkCategoryBindings[remarkText];
        }
        saveRemarkCategoryBindings();
        
        // 刷新所有面板
        renderRemarkTags();
        renderAddRemarkTags();
        renderBatchRemarkTags();
        
        document.body.removeChild(dialog);
    };
}

// 删除指定的备注历史（记一笔弹窗）
function deleteAddRemarkFromHistory(index) {
    if (index >= 0 && index < remarkHistory.length) {
        const remarkItem = remarkHistory[index];
        const text = typeof remarkItem === 'string' ? remarkItem : remarkItem.text;
        const confirmed = confirm('确定要删除该备注标签吗？\n\n内容：' + text + '\n\n删除后可通过输入新备注重新添加。');
        
        if (confirmed) {
            // 删除绑定关系
            unbindRemarkFromAllCategories(text);
            
            // 从历史记录中删除
            remarkHistory.splice(index, 1);
            saveRemarkHistory();
            
            // 刷新所有面板
            renderAddRemarkTags();
            renderRemarkTags();
            renderBatchRemarkTags();
        }
    }
}

// 添加标签到备注输入框（记一笔弹窗）
function addRemarkTagToAddInput(tagText) {
    const remarkInput = document.getElementById('remark');
    const currentValue = remarkInput.value.trim();
    
    if (currentValue) {
        remarkInput.value = currentValue + ' ' + tagText;
    } else {
        remarkInput.value = tagText;
    }
    
    // 聚焦到输入框
    remarkInput.focus();
}

// 防抖变量
let editAmountDebounceTimer = null;

// 清除金额输入错误提示
function clearEditAmountError() {
    const amountInput = document.getElementById('edit-amount');
    const errorDiv = document.getElementById('edit-amount-error');
    amountInput.classList.remove('error');
    errorDiv.style.display = 'none';
    errorDiv.textContent = '';
}

// 显示金额输入错误提示
function showEditAmountError(message) {
    const amountInput = document.getElementById('edit-amount');
    const errorDiv = document.getElementById('edit-amount-error');
    amountInput.classList.add('error');
    errorDiv.textContent = message;
    errorDiv.style.display = 'block';
}

// 验证金额格式
function validateEditAmount(value) {
    if (!value || value === '-' || value === '.') {
        return { valid: false, message: '请输入金额' };
    }
    
    const pattern = /^-?\d+(\.\d{1,2})?$/;
    if (!pattern.test(value)) {
        return { valid: false, message: '请输入有效的金额格式，支持整数或两位小数' };
    }
    
    const parsedAmount = parseFloat(value);
    if (parsedAmount === 0) {
        return { valid: false, message: '金额不能为0' };
    }
    
    return { valid: true };
}

// 根据金额更新交易类型
function updateTransactionTypeByAmount(value) {
    const incomeRadio = document.querySelector('#edit-bill-form input[name="type"][value="income"]');
    const expenseRadio = document.querySelector('#edit-bill-form input[name="type"][value="expense"]');
    
    if (!incomeRadio || !expenseRadio) return;
    
    const parsedAmount = parseFloat(value);
    if (isNaN(parsedAmount)) return;
    
    if (parsedAmount < 0) {
        expenseRadio.checked = true;
        expenseRadio.parentElement.classList.add('auto-selected');
        incomeRadio.parentElement.classList.remove('auto-selected');
        updateEditCategories('expense');
    } else if (parsedAmount > 0) {
        incomeRadio.checked = true;
        incomeRadio.parentElement.classList.add('auto-selected');
        expenseRadio.parentElement.classList.remove('auto-selected');
        updateEditCategories('income');
    }
}

// 设置编辑账单金额输入监听
function setupEditAmountInputListener() {
    const editAmountInput = document.getElementById('edit-amount');
    // 先移除旧的监听器，防止重复绑定
    const newInput = editAmountInput.cloneNode(true);
    editAmountInput.parentNode.replaceChild(newInput, editAmountInput);
    
    const amountInput = document.getElementById('edit-amount');
    
    // 输入处理函数
    function handleAmountInput(value) {
        let processedValue = value;
        
        // 移除非数字、小数点和负号
        processedValue = processedValue.replace(/[^0-9.-]/g, '');
        
        // 处理负号
        const hasNegative = processedValue.startsWith('-');
        // 移除所有负号，然后只在开头添加一个
        processedValue = processedValue.replace(/-/g, '');
        if (hasNegative) {
            processedValue = '-' + processedValue;
        }
        
        // 处理小数点
        const parts = processedValue.split('.');
        if (parts.length > 2) {
            // 只保留第一个小数点
            processedValue = parts[0] + '.' + parts.slice(1).join('');
        }
        
        // 限制小数位数为2位
        if (parts.length === 2 && parts[1].length > 2) {
            processedValue = parts[0] + '.' + parts[1].substring(0, 2);
        }
        
        // 限制输入长度
        if (processedValue.length > 10) {
            processedValue = processedValue.substring(0, 10);
        }
        
        // 处理特殊情况
        if (processedValue === '.') {
            processedValue = '0.';
        } else if (processedValue.startsWith('-.') && !processedValue.startsWith('-0.')) {
            processedValue = '-0.' + processedValue.substring(2);
        }
        
        return processedValue;
    }
    
    // 监听输入事件
    amountInput.addEventListener('input', function(e) {
        // 清除之前的定时器
        if (editAmountDebounceTimer) {
            clearTimeout(editAmountDebounceTimer);
        }
        
        let value = e.target.value;
        value = handleAmountInput(value);
        e.target.value = value;
        
        // 设置新的定时器（300ms防抖）
        editAmountDebounceTimer = setTimeout(() => {
            // 验证金额格式
            const validation = validateEditAmount(value);
            if (validation.valid) {
                clearEditAmountError();
                // 根据金额更新交易类型
                updateTransactionTypeByAmount(value);
            } else {
                // 只有当用户输入完成且不为空时才显示错误
                if (value && value !== '-' && value !== '.') {
                    showEditAmountError(validation.message);
                }
            }
        }, 300);
    });
    
    // 监听粘贴事件
    amountInput.addEventListener('paste', function(e) {
        setTimeout(() => {
            let value = e.target.value;
            value = handleAmountInput(value);
            e.target.value = value;
            
            const validation = validateEditAmount(value);
            if (validation.valid) {
                clearEditAmountError();
                updateTransactionTypeByAmount(value);
            } else {
                if (value && value !== '-' && value !== '.') {
                    showEditAmountError(validation.message);
                }
            }
        }, 10);
    });
}

function exportBillDetailRecords() {
    const targetYear = currentYear;
    const targetMonth = currentMonth;
    
    const records = getRecords();
    const filteredRecords = records.filter(record => {
        const recordYear = new Date(record.date).getFullYear();
        const recordMonth = new Date(record.date).getMonth() + 1;
        return recordYear === targetYear && recordMonth === targetMonth;
    });
    
    if (filteredRecords.length === 0) {
        alert('暂无数据可导出');
        return;
    }
    
    // 计算收支统计
    const income = filteredRecords.filter(r => r.type === 'income').reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const expense = filteredRecords.filter(r => r.type === 'expense').reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const balance = income - expense;
    
    // 准备导出数据
    const exportData = filteredRecords.map(record => ({
        '日期': record.date,
        '类型': record.type === 'income' ? '收入' : '支出',
        '分类': record.category,
        '金额': parseFloat(record.amount),
        '备注': record.remark || ''
    }));
    
    // 添加统计信息
    exportData.push({});
    exportData.push({
        '日期': '统计',
        '类型': '收入',
        '分类': '合计',
        '金额': income,
        '备注': ''
    });
    exportData.push({
        '日期': '统计',
        '类型': '支出',
        '分类': '合计',
        '金额': expense,
        '备注': ''
    });
    exportData.push({
        '日期': '统计',
        '类型': balance >= 0 ? '结余' : '亏损',
        '分类': '合计',
        '金额': balance,
        '备注': ''
    });
    
    // 创建工作簿和工作表
    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, targetYear + '年' + targetMonth + '月账单');
    
    // 设置列宽
    worksheet['!cols'] = [
        { wch: 12 },  // 日期
        { wch: 8 },   // 类型
        { wch: 10 },  // 分类
        { wch: 12 },  // 金额
        { wch: 30 }   // 备注
    ];
    
    // 导出Excel文件
    const fileName = `账单记录_${targetYear}年${targetMonth}月.xlsx`;
    XLSX.writeFile(workbook, fileName);
}

function renderBillList(records, year, month) {
    const content = document.getElementById('bill-detail-content');
    
    // 计算收支统计
    const income = records.filter(r => r.type === 'income').reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const expense = records.filter(r => r.type === 'expense').reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const balance = income - expense;
    
    // 按日期倒序排列
    const sortedRecords = [...records].sort((a, b) => new Date(b.date) - new Date(a.date));
    
    // 生成账单列表
    let html = `
        <div class="bill-detail-section">
            <h4>${year}年${month}月账单</h4>
            <div class="bill-detail-row">
                <span class="bill-detail-label">收入</span>
                <span class="bill-detail-value income">+¥${income.toFixed(2)}</span>
            </div>
            <div class="bill-detail-row">
                <span class="bill-detail-label">支出</span>
                <span class="bill-detail-value expense">-¥${expense.toFixed(2)}</span>
            </div>
            <div class="bill-detail-row">
                <span class="bill-detail-label">结余</span>
                <span class="bill-detail-value ${balance >= 0 ? 'income' : 'expense'}">¥${balance.toFixed(2)}</span>
            </div>
            <div class="bill-detail-row">
                <span class="bill-detail-label">记录数</span>
                <span class="bill-detail-value">${records.length} 条</span>
            </div>
        </div>
    `;
    
    html += '<div class="bill-list-container">';
    
    // 添加账单明细标题和删除全部账单按钮
    if (records.length > 0) {
        html += `
            <div style="display: flex; justify-content: space-between; align-items: center; margin: 20px 0 15px 0;">
                <h3 style="color: #2c3e50; margin: 0;">账单明细</h3>
                <button class="delete-all-btn" onclick="confirmDeleteAllBills(${year}, ${month})" style="background-color: #e74c3c; color: white; padding: 6px 12px; border: none; border-radius: 4px; cursor: pointer; font-size: 14px;">
                    删除全部账单
                </button>
            </div>
        `;
    } else {
        html += '<h3 style="margin: 20px 0 15px 0; color: #2c3e50;">账单明细</h3>';
    }
    
    html += '<div class="bill-list">';
    
    sortedRecords.forEach((record, index) => {
        const typeText = record.type === 'income' ? '收入' : '支出';
        const typeClass = record.type === 'income' ? 'income' : 'expense';
        const amountPrefix = record.type === 'income' ? '+' : '-';
        
        html += `
            <div class="bill-item" data-id="${record.id}">
                <div class="bill-item-main" onclick="openBillDetailModal('${record.id}')">
                    <div class="bill-item-date">${record.date}</div>
                    <div class="bill-item-category">${record.category}</div>
                </div>
                <div class="bill-item-right">
                    <div class="bill-item-amount ${typeClass}">${amountPrefix}¥${parseFloat(record.amount).toFixed(2)}</div>
                    <div class="bill-item-actions">
                        <button class="bill-action-btn edit" onclick="event.stopPropagation(); editBillRecord('${record.id}')" title="编辑">✏️</button>
                        <button class="bill-action-btn delete" onclick="event.stopPropagation(); confirmDeleteBillRecord('${record.id}')" title="删除">🗑️</button>
                    </div>
                </div>
            </div>
        `;
    });
    
    html += '</div></div>';
    
    content.innerHTML = html;
}

function openBillDetailModal(recordId) {
    const modal = document.getElementById('bill-detail-modal');
    const content = document.getElementById('bill-detail-content');
    
    // 显示加载状态
    content.innerHTML = `
        <div class="bill-detail-loading">
            <p>正在加载账单详情...</p>
        </div>
    `;
    
    modal.style.display = 'flex';
    
    // 确保在500ms内显示
    setTimeout(() => {
        try {
            const records = getRecords();
            const record = records.find(r => r.id === recordId);
            
            if (!record) {
                content.innerHTML = `
                    <div class="bill-detail-error">
                        <p>未找到该账单记录</p>
                        <button onclick="showBillDetailsList()" class="submit-btn" style="margin-top: 15px;">返回列表</button>
                    </div>
                `;
                return;
            }
            
            renderBillDetail(record);
        } catch (error) {
            content.innerHTML = `
                <div class="bill-detail-error">
                    <p>数据加载失败</p>
                    <p style="font-size: 0.9rem;">${error.message}</p>
                    <button onclick="showBillDetailsList()" class="submit-btn" style="margin-top: 15px;">返回列表</button>
                </div>
            `;
        }
    }, 100);
}

function renderBillDetail(record) {
    const content = document.getElementById('bill-detail-content');
    
    const typeText = record.type === 'income' ? '收入' : '支出';
    const typeClass = record.type === 'income' ? 'income' : 'expense';
    const amountPrefix = record.type === 'income' ? '+' : '-';
    const remarkText = record.remark || '无';
    const recordYear = new Date(record.date).getFullYear();
    const recordMonth = new Date(record.date).getMonth() + 1;
    
    content.innerHTML = `
        <div class="bill-detail-section">
            <h4>基本信息</h4>
            <div class="bill-detail-row">
                <span class="bill-detail-label">账单编号</span>
                <span class="bill-detail-value bill-detail-id">${record.id}</span>
            </div>
            <div class="bill-detail-row">
                <span class="bill-detail-label">日期</span>
                <span class="bill-detail-value">${record.date}</span>
            </div>
            <div class="bill-detail-row">
                <span class="bill-detail-label">类型</span>
                <span class="bill-detail-value ${typeClass}">${typeText}</span>
            </div>
            <div class="bill-detail-row">
                <span class="bill-detail-label">分类</span>
                <span class="bill-detail-value">${record.category}</span>
            </div>
        </div>
        
        <div class="bill-detail-section">
            <h4>金额信息</h4>
            <div class="bill-detail-row">
                <span class="bill-detail-label">金额</span>
                <span class="bill-detail-value ${typeClass}" style="font-size: 1.5rem; font-weight: bold;">
                    ${amountPrefix}¥${parseFloat(record.amount).toFixed(2)}
                </span>
            </div>
        </div>
        
        <div class="bill-detail-section">
            <h4>备注信息</h4>
            <div class="bill-detail-row">
                <span class="bill-detail-value remark">${remarkText}</span>
            </div>
        </div>
        
        <div class="bill-detail-section">
            <h4>系统信息</h4>
            <div class="bill-detail-row">
                <span class="bill-detail-label">创建时间</span>
                <span class="bill-detail-value">${new Date(parseInt(record.id)).toLocaleString()}</span>
            </div>
            <div class="bill-detail-row">
                <span class="bill-detail-label">所属账本</span>
                <span class="bill-detail-value">${recordYear}年${recordMonth}月</span>
            </div>
        </div>
        
        <button onclick="showBillDetailsList()" class="cancel-btn" style="width: 100%; margin-top: 20px;">返回列表</button>
    `;
}

function closeBillDetailModal() {
    const modal = document.getElementById('bill-detail-modal');
    modal.style.display = 'none';
}

// 编辑账单
function editBillRecord(recordId) {
    const records = getRecords();
    const record = records.find(r => r.id === recordId);
    
    if (!record) {
        alert('未找到该账单记录');
        return;
    }
    
    // 填充表单数据
    document.getElementById('edit-record-id').value = record.id;
    document.getElementById('edit-date').value = record.date;
    // 确保金额显示为正值，无论交易类型
    document.getElementById('edit-amount').value = record.amount;
    document.getElementById('edit-remark').value = record.remark || '';
    
    // 设置类型
    document.querySelector('#edit-bill-form input[name="type"][value="' + record.type + '"]').checked = true;
    
    // 更新分类选项
    updateEditCategories(record.type, record.category);
    
    // 渲染备注历史
    renderRemarkHistory();
    
    // 添加备注输入框事件监听
    const remarkInput = document.getElementById('edit-remark');
    remarkInput.addEventListener('focus', showRemarkHistory);
    remarkInput.addEventListener('blur', hideRemarkHistory);
    
    // 显示编辑弹窗
    document.getElementById('edit-bill-modal').style.display = 'flex';
    
    // 重置错误状态
    clearEditAmountError();
    
    // 添加金额输入事件监听（与记一笔功能保持一致）
    setupEditAmountInputListener();
}

// 更新编辑表单的分类选项
function updateEditCategories(type, selectedCategory) {
    const categorySelect = document.getElementById('edit-category');
    categorySelect.innerHTML = '';
    
    // 如果没有选中的分类，添加默认提示选项"待选择" - 作为占位提示，不可选择
    if (!selectedCategory) {
        const defaultOption = document.createElement('option');
        defaultOption.value = '';
        defaultOption.textContent = '待选择';
        defaultOption.selected = true;
        defaultOption.disabled = true;
        categorySelect.appendChild(defaultOption);
    }
    
    // 添加具体分类选项
    const categoryList = categories[type] || [];
    categoryList.forEach(cat => {
        const option = document.createElement('option');
        option.value = cat;
        option.textContent = cat;
        if (cat === selectedCategory) {
            option.selected = true;
        }
        categorySelect.appendChild(option);
    });
}

// 保存编辑
function saveBillEdit() {
    const recordId = document.getElementById('edit-record-id').value;
    const date = document.getElementById('edit-date').value;
    const amount = document.getElementById('edit-amount').value.trim();
    const type = document.querySelector('#edit-bill-form input[name="type"]:checked').value;
    const category = document.getElementById('edit-category').value;
    const remark = document.getElementById('edit-remark').value.trim();
    
    // 数据验证
    if (!date || !amount || !category) {
        alert('请填写所有必填字段');
        return;
    }
    
    // 验证金额格式
    const validation = validateEditAmount(amount);
    if (!validation.valid) {
        showEditAmountError(validation.message);
        return;
    }
    
    const parsedAmount = parseFloat(amount);
    
    // 获取记录并更新
    const records = getRecords();
    const recordIndex = records.findIndex(r => r.id === recordId);
    
    if (recordIndex === -1) {
        alert('未找到该账单记录');
        return;
    }
    
    // 更新记录 - 使用绝对值存储金额，类型由type字段决定
    records[recordIndex] = {
        ...records[recordIndex],
        date,
        amount: Math.abs(parsedAmount).toFixed(2),
        type,
        category,
        remark,
        year: new Date(date).getFullYear(),
        month: new Date(date).getMonth() + 1
    };
    
    // 添加备注到历史记录（仅当备注发生变化且不为空时，同时记录关联的分类）
    const originalRemark = records[recordIndex].remark || '';
    if (remark && remark !== originalRemark) {
        const result = addToRemarkHistory(remark, category);
        if (!result.success && result.reason !== '备注内容为空') {
            showRemarkCapacityWarning(result.reason);
        }
    }
    
    saveRecords(records);
    
    // 刷新快捷备注面板（因为可能添加了新备注）
    renderRemarkTags();
    renderAddRemarkTags();
    renderBatchRemarkTags();
    
    // 清除账单详情缓存，确保刷新列表
    billDetailCache = {
        data: null,
        year: null,
        month: null,
        timestamp: null
    };
    
    // 关闭编辑弹窗
    closeEditBillModal();
    
    // 检查账单详情页面是否显示
    const billDetailView = document.getElementById('bill-detail-view');
    if (billDetailView.classList.contains('active')) {
        // 刷新账单列表（showBillDetailsPage内部会恢复滚动位置）
        showBillDetailsPage();
    }
    
    // 更新统计数据和图表
    updateStats();
    updateCharts();
}

// 关闭编辑弹窗
function closeEditBillModal() {
    const modal = document.getElementById('edit-bill-modal');
    modal.style.display = 'none';
    // 清除定时器
    if (editAmountDebounceTimer) {
        clearTimeout(editAmountDebounceTimer);
    }
}

// 测试金额格式验证
function testAmountValidation() {
    console.log('=== 开始金额格式验证测试 ===');
    
    const testCases = [
        // 有效格式
        { value: '100', expected: true, description: '正整数' },
        { value: '100.5', expected: true, description: '正一位小数' },
        { value: '100.50', expected: true, description: '正两位小数' },
        { value: '-100', expected: true, description: '负整数' },
        { value: '-100.5', expected: true, description: '负一位小数' },
        { value: '-100.50', expected: true, description: '负两位小数' },
        // 无效格式
        { value: '0', expected: false, description: '零值' },
        { value: '100.500', expected: false, description: '三位小数' },
        { value: 'abc', expected: false, description: '非数字字符' },
        { value: '10-0', expected: false, description: '中间带负号' },
        { value: '100..5', expected: false, description: '两个小数点' },
        { value: '-', expected: false, description: '仅负号' },
        { value: '.', expected: false, description: '仅小数点' },
        { value: '', expected: false, description: '空值' }
    ];
    
    let passed = 0;
    let failed = 0;
    
    testCases.forEach((testCase, index) => {
        const result = validateEditAmount(testCase.value);
        const success = result.valid === testCase.expected;
        
        if (success) {
            console.log(`✓ 测试 ${index + 1} 通过: ${testCase.description} (${testCase.value})`);
            passed++;
        } else {
            console.error(`✗ 测试 ${index + 1} 失败: ${testCase.description} (${testCase.value})`);
            console.error(`  期望: ${testCase.expected}, 实际: ${result.valid}`);
            failed++;
        }
    });
    
    console.log(`\n=== 测试完成: ${passed} 通过, ${failed} 失败 ===`);
    return { passed, failed };
}

// 测试金额与类型自动关联
function testTypeAutoSwitch() {
    console.log('=== 开始金额与类型自动关联测试 ===');
    
    console.log('请在编辑账单界面中进行手动测试:');
    console.log('1. 输入正数 - 应自动切换为收入类型');
    console.log('2. 输入负数 - 应自动切换为支出类型');
    console.log('3. 在正数和负数之间切换 - 类型应相应更新');
    console.log('4. 验证分类选项是否也相应更新');
    console.log('5. 验证编辑初始化时金额是否显示为正值');
    
    console.log('\n提示: 使用testAmountValidation()函数可以测试金额格式验证逻辑');
    
    return true;
}

// 确认删除账单
function confirmDeleteBillRecord(recordId) {
    const records = getRecords();
    const record = records.find(r => r.id === recordId);
    
    if (!record) {
        alert('未找到该账单记录');
        return;
    }
    
    const confirmed = confirm('确定要删除这条账单记录吗？\n\n日期：' + record.date + '\n分类：' + record.category + '\n金额：¥' + parseFloat(record.amount).toFixed(2) + '\n\n此操作不可撤销。');
    
    if (confirmed) {
        deleteBillRecord(recordId);
    }
}

// 确认删除全部账单
function confirmDeleteAllBills(year, month) {
    const records = getRecords();
    const monthRecords = records.filter(record => 
        record.year === year && record.month === month
    );
    
    if (monthRecords.length === 0) {
        alert('该月账本中没有账单记录');
        return;
    }
    
    const confirmed = confirm('确定要删除该月账本中的所有账单吗？\n\n当前共有 ' + monthRecords.length + ' 条记录\n\n此操作不可撤销');
    
    if (confirmed) {
        deleteAllBills(year, month);
    }
}

// 删除账单
function deleteBillRecord(recordId) {
    // 保存弹窗的滚动位置
    const modalContent = document.querySelector('#bill-detail-modal .modal-content');
    const scrollPosition = modalContent ? modalContent.scrollTop : 0;
    
    const records = getRecords();
    const recordToDelete = records.find(r => r.id === recordId);
    const filteredRecords = records.filter(r => r.id !== recordId);
    
    saveRecords(filteredRecords);
    
    // 清除账单详情缓存，确保刷新列表
    billDetailCache = {
        data: null,
        year: null,
        month: null,
        timestamp: null
    };
    
    // 检查并删除空账本
    if (recordToDelete) {
        checkAndDeleteEmptyLedger(recordToDelete.year, recordToDelete.month);
    }
    
    // 刷新账单列表
    showBillDetailsList();
    
    // 恢复弹窗的滚动位置
    setTimeout(() => {
        if (modalContent) {
            modalContent.scrollTop = scrollPosition;
        }
    }, 150); // 等待DOM更新完成
    
    // 更新统计数据和图表
    updateStats();
    updateCharts();
}

// 删除指定年月的所有账单
function deleteAllBills(year, month) {
    try {
        const records = getRecords();
        const filteredRecords = records.filter(record => 
            !(record.year === year && record.month === month)
        );
        
        saveRecords(filteredRecords);
        
        // 清除账单详情缓存，确保刷新列表
        billDetailCache = {
            data: null,
            year: null,
            month: null,
            timestamp: null
        };
        
        // 检查并删除空账本
        checkAndDeleteEmptyLedger(year, month);
        
        // 更新统计数据和图表
        updateStats();
        updateCharts();
        
        // 显示操作成功的反馈提示
        alert('已成功删除该月账本中的所有账单');
    } catch (error) {
        console.error('删除全部账单失败:', error);
        alert('删除失败，请稍后重试');
    }
}

// 批量修改功能
let selectedBillIds = [];

function initBatchEditFeature() {
    // 批量修改弹窗事件
    document.getElementById('close-batch-edit').addEventListener('click', closeBatchEditModal);
    document.getElementById('cancel-batch-edit').addEventListener('click', closeBatchEditModal);
    document.getElementById('save-batch-edit').addEventListener('click', saveBatchEdit);
    
    // 点击弹窗背景关闭
    document.getElementById('batch-edit-modal').addEventListener('click', function(e) {
        if (e.target === this) {
            closeBatchEditModal();
        }
    });
}

function enterBatchEditMode() {
    selectedBillIds = [];
    
    // 显示所有复选框
    document.querySelectorAll('.bill-item-checkbox').forEach(checkbox => {
        checkbox.style.display = 'block';
    });
    
    // 隐藏批量修改按钮，显示修改和取消按钮
    document.querySelector('.batch-edit-btn').style.display = 'none';
    document.querySelector('.batch-edit-confirm-btn').style.display = 'inline-block';
    document.querySelector('.batch-edit-cancel-btn').style.display = 'inline-block';
    
    // 添加批量修改模式样式
    document.querySelector('.bill-detail-view-content').classList.add('batch-edit-mode');
    
    // 更新操作按钮状态
    updateBatchEditConfirmButton();
}

function exitBatchEditMode() {
    selectedBillIds = [];
    
    // 隐藏所有复选框并取消选中
    document.querySelectorAll('.bill-item-checkbox').forEach(checkbox => {
        checkbox.style.display = 'none';
        checkbox.checked = false;
    });
    
    // 显示批量修改按钮，隐藏修改和取消按钮
    document.querySelector('.batch-edit-btn').style.display = 'inline-block';
    document.querySelector('.batch-edit-confirm-btn').style.display = 'none';
    document.querySelector('.batch-edit-cancel-btn').style.display = 'none';
    
    // 移除批量修改模式样式
    document.querySelector('.bill-detail-view-content').classList.remove('batch-edit-mode');
}

function toggleBillSelection(billId, checkbox) {
    const index = selectedBillIds.indexOf(billId);
    if (checkbox.checked) {
        if (index === -1) {
            selectedBillIds.push(billId);
        }
    } else {
        if (index !== -1) {
            selectedBillIds.splice(index, 1);
        }
    }
    
    // 更新操作按钮状态
    updateBatchEditConfirmButton();
}

function updateBatchEditConfirmButton() {
    const confirmBtn = document.querySelector('.batch-edit-confirm-btn');
    if (confirmBtn) {
        confirmBtn.disabled = selectedBillIds.length === 0;
        if (selectedBillIds.length === 0) {
            confirmBtn.style.opacity = '0.5';
            confirmBtn.style.cursor = 'not-allowed';
        } else {
            confirmBtn.style.opacity = '1';
            confirmBtn.style.cursor = 'pointer';
        }
    }
}

function openBatchEditModal() {
    if (selectedBillIds.length === 0) {
        alert('请至少选择一个账单');
        return;
    }
    
    // 清空表单
    document.getElementById('batch-date').value = '';
    document.getElementById('batch-remark').value = '';
    
    // 渲染快捷备注标签
    renderBatchRemarkTags();
    
    // 显示弹窗
    document.getElementById('batch-edit-modal').style.display = 'flex';
}

function closeBatchEditModal() {
    document.getElementById('batch-edit-modal').style.display = 'none';
}

function saveBatchEdit() {
    if (selectedBillIds.length === 0) {
        alert('请至少选择一个账单');
        return;
    }
    
    const date = document.getElementById('batch-date').value;
    const remark = document.getElementById('batch-remark').value.trim();
    
    if (date && !isValidDate(date)) {
        alert('日期格式无效');
        return;
    }
    
    if (remark.length > 200) {
        alert('备注长度不能超过200个字符');
        return;
    }
    
    billDetailCache.scrollPosition = window.scrollY;
    
    const records = getRecords();
    const updatedRecords = records.map(record => {
        if (selectedBillIds.includes(record.id)) {
            const updatedRecord = { ...record };
            
            if (date) {
                updatedRecord.date = date;
                updatedRecord.year = new Date(date).getFullYear();
                updatedRecord.month = new Date(date).getMonth() + 1;
            }
            
            if (remark !== '') {
                updatedRecord.remark = remark;
                // 添加备注到历史记录（仅当备注发生变化时，同时记录原记录的分类关联）
                const originalRemark = record.remark || '';
                if (remark !== originalRemark) {
                    const result = addToRemarkHistory(remark, record.category || '');
                    if (!result.success) {
                        // 记录失败但继续处理
                        console.warn('添加备注到历史记录失败:', result.reason);
                    }
                }
            }
            
            return updatedRecord;
        }
        return record;
    });
    
    saveRecords(updatedRecords);
    
    // 刷新快捷备注面板（因为可能添加了新备注）
    renderRemarkTags();
    renderAddRemarkTags();
    renderBatchRemarkTags();
    
    billDetailCache = {
        data: null,
        year: null,
        month: null,
        timestamp: null
    };
    
    closeBatchEditModal();
    exitBatchEditMode();
    
    const billDetailView = document.getElementById('bill-detail-view');
    if (billDetailView.classList.contains('active')) {
        showBillDetailsPage();
    }
    
    updateStats();
    updateCharts();
}

function isValidDate(dateString) {
    const date = new Date(dateString);
    return date instanceof Date && !isNaN(date.getTime());
}

// 渲染批量修改弹窗的快捷备注标签
function renderBatchRemarkTags() {
    // 先进行数据迁移
    migrateRemarkHistory();
    
    const tagsPanel = document.getElementById('batch-tags-panel');
    const tagsPanelList = document.getElementById('batch-tags-panel-list');
    
    // 清空现有标签
    tagsPanelList.innerHTML = '';
    
    // 如果没有历史备注记录，显示空状态
    if (remarkHistory.length === 0) {
        const emptyState = document.createElement('div');
        emptyState.style.cssText = 'text-align: center; color: #6c757d; font-size: 12px; padding: 20px 0;';
        emptyState.textContent = '暂无备注标签';
        tagsPanelList.appendChild(emptyState);
        return;
    }
    
    // 添加过渡动画（开始时隐藏）
    tagsPanelList.style.opacity = '0';
    tagsPanelList.style.transform = 'translateY(10px)';
    tagsPanelList.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
    
    // 使用历史备注记录生成标签按钮
    remarkHistory.forEach((remarkItem, index) => {
        const text = typeof remarkItem === 'string' ? remarkItem : remarkItem.text;
        const count = typeof remarkItem === 'string' ? 1 : remarkItem.count;
        const boundCategories = getCategoriesByRemark(text);
        
        const tagBtn = document.createElement('div');
        tagBtn.className = 'remark-tag';
        
        // 标签内容容器
        const tagContent = document.createElement('div');
        tagContent.className = 'tag-content';
        tagContent.style.cssText = 'flex: 1; display: flex; flex-direction: column; cursor: pointer; min-width: 0;';
        
        // 标签文本
        const tagText = document.createElement('span');
        tagText.className = 'tag-text';
        tagText.textContent = text;
        tagContent.appendChild(tagText);
        
        // 分类和次数指示器
        const metaInfo = document.createElement('div');
        metaInfo.style.cssText = 'font-size: 10px; color: #999; margin-top: 2px; display: flex; gap: 6px; flex-wrap: wrap;';
        
        // 多分类指示器
        if (boundCategories.length > 0) {
            boundCategories.forEach((cat, catIndex) => {
                const categoryIndicator = document.createElement('span');
                categoryIndicator.className = 'tag-category';
                categoryIndicator.textContent = cat;
                categoryIndicator.style.cssText = `
                    color: #3498db;
                    ${catIndex > 0 ? 'margin-left: 4px;' : ''}
                `;
                
                // 多个分类时添加分隔符
                if (catIndex > 0) {
                    const separator = document.createElement('span');
                    separator.textContent = '·';
                    separator.style.cssText = 'color: #ddd; margin-right: 2px;';
                    metaInfo.appendChild(separator);
                }
                
                metaInfo.appendChild(categoryIndicator);
            });
            
            // 多分类提示（超过2个分类时显示）
            if (boundCategories.length > 2) {
                const moreIndicator = document.createElement('span');
                moreIndicator.textContent = `+${boundCategories.length - 2}`;
                moreIndicator.style.cssText = 'color: #999; font-size: 9px;';
                metaInfo.appendChild(moreIndicator);
            }
        }
        
        // 使用次数指示器
        if (count > 1) {
            const countIndicator = document.createElement('span');
            countIndicator.className = 'tag-count';
            countIndicator.textContent = count + '次';
            countIndicator.style.cssText = 'color: #999; margin-left: 4px;';
            metaInfo.appendChild(countIndicator);
        }
        
        if (metaInfo.children.length > 0) {
            tagContent.appendChild(metaInfo);
        }
        
        tagBtn.appendChild(tagContent);
        
        // 操作按钮容器
        const actionsContainer = document.createElement('div');
        actionsContainer.className = 'tag-actions';
        actionsContainer.style.cssText = 'display: flex; gap: 4px; flex-shrink: 0;';
        
        // 绑定分类按钮
        const bindBtn = document.createElement('span');
        bindBtn.className = 'tag-bind';
        bindBtn.textContent = '⚙';
        bindBtn.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: center;
            width: 18px;
            height: 18px;
            font-size: 11px;
            color: #999;
            background-color: transparent;
            border-radius: 50%;
            cursor: pointer;
            transition: all 0.15s ease;
            opacity: 0;
        `;
        bindBtn.onclick = function(e) {
            e.stopPropagation();
            showBindCategoryDialog(text, index);
        };
        actionsContainer.appendChild(bindBtn);
        
        // 删除按钮
        const deleteBtn = document.createElement('span');
        deleteBtn.className = 'tag-delete';
        deleteBtn.textContent = '×';
        deleteBtn.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: center;
            width: 18px;
            height: 18px;
            font-size: 14px;
            font-weight: bold;
            color: #999;
            background-color: transparent;
            border-radius: 50%;
            cursor: pointer;
            transition: all 0.15s ease;
            opacity: 0;
        `;
        deleteBtn.onclick = function(e) {
            e.stopPropagation();
            deleteBatchRemarkFromHistory(index);
        };
        actionsContainer.appendChild(deleteBtn);
        
        tagBtn.appendChild(actionsContainer);
        
        // 悬停时显示操作按钮
        tagBtn.onmouseenter = function() {
            bindBtn.style.opacity = '1';
            deleteBtn.style.opacity = '1';
        };
        tagBtn.onmouseleave = function() {
            bindBtn.style.opacity = '0';
            deleteBtn.style.opacity = '0';
        };
        
        // 点击标签填充内容
        tagContent.onclick = function(e) {
            e.stopPropagation();
            incrementRemarkUsage(index);
            addBatchRemarkTagToInput(text);
            // 重新渲染以更新排序
            renderRemarkTags();
            renderAddRemarkTags();
            renderBatchRemarkTags();
        };
        
        tagsPanelList.appendChild(tagBtn);
    });
    
    // 启用过渡动画
    setTimeout(() => {
        tagsPanelList.style.opacity = '1';
        tagsPanelList.style.transform = 'translateY(0)';
    }, 10);
}

// 删除指定的批量修改备注历史
function deleteBatchRemarkFromHistory(index) {
    if (index >= 0 && index < remarkHistory.length) {
        const remarkItem = remarkHistory[index];
        const text = typeof remarkItem === 'string' ? remarkItem : remarkItem.text;
        const confirmed = confirm('确定要删除该备注标签吗？\n\n内容：' + text + '\n\n删除后可通过输入新备注重新添加。');
        
        if (confirmed) {
            remarkHistory.splice(index, 1);
            saveRemarkHistory();
            renderBatchRemarkTags();
            renderRemarkTags();
            renderAddRemarkTags();
        }
    }
}

// 添加标签到批量修改弹窗的备注输入框
function addBatchRemarkTagToInput(tagText) {
    const remarkInput = document.getElementById('batch-remark');
    const currentValue = remarkInput.value.trim();
    
    if (currentValue) {
        remarkInput.value = currentValue + ' ' + tagText;
    } else {
        remarkInput.value = tagText;
    }
    
    // 聚焦到输入框
    remarkInput.focus();
}
