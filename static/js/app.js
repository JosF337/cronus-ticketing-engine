/**
 * CRONUS TICKETING SYSTEM - EXECUTIVE COMMAND CENTER v2
 * Part 1: Initialization, State Management, and SVG Iconography
 */

let currentUser = null;
let globalTickets = [];
let activeTab = 'active'; 
let activeHierarchyView = 'standard';
let activeFilter = 'ALL';
let activeSort = 'date_desc';
let globalDepartments = [];
let globalCategories = []; // PHASE 2: Dynamic Category State
let pollingInterval = null; 

let currentPage = 1;
const ITEMS_PER_PAGE = 60;

// ==========================================
// SECURITY & SESSION MANAGEMENT
// ==========================================
let idleTimer;
function resetIdleTimer() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
        alert("Session expired due to inactivity. Please log in again.");
        logout();
    }, 600000); // 10 minutes
}
['mousemove', 'keydown', 'scroll', 'click'].forEach(evt => document.addEventListener(evt, resetIdleTimer));

// ==========================================
// EXECUTIVE UI UTILITIES & SVGS
// ==========================================
function initTheme() {
    if (localStorage.theme === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        document.documentElement.classList.add('dark');
    } else {
        document.documentElement.classList.remove('dark');
    }
}
function toggleTheme() {
    document.documentElement.classList.toggle('dark');
    localStorage.theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function escapeHTML(str) {
    if (!str) return '';
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
    return str.replace(/[&<>"']/g, function(m) { return map[m]; });
}

// PHASE 2: SVG Priority Badges (Emojis Eradicated)
function getPriorityBadge(level) {
    const svgIcon = `<svg class="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>`;
    switch(parseInt(level)) {
        case 1: return `<span class="px-2.5 py-1 bg-rose-100 dark:bg-rose-900/30 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 rounded-md text-[10px] font-black uppercase tracking-widest flex items-center shadow-sm"> ${svgIcon} P1 Critical</span>`;
        case 2: return `<span class="px-2.5 py-1 bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 rounded-md text-[10px] font-black uppercase tracking-widest flex items-center shadow-sm"> ${svgIcon} P2 High</span>`;
        case 3: return `<span class="px-2.5 py-1 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800 rounded-md text-[10px] font-black uppercase tracking-widest flex items-center shadow-sm">P3 Normal</span>`;
        case 4: return `<span class="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded-md text-[10px] font-black uppercase tracking-widest flex items-center">P4 Low</span>`;
        case 5: return `<span class="px-2.5 py-1 bg-slate-50 dark:bg-slate-900 text-slate-400 dark:text-slate-500 border border-slate-100 dark:border-slate-800 rounded-md text-[10px] font-black uppercase tracking-widest flex items-center opacity-80">P5 Non-Urgent</span>`;
        default: return '';
    }
}

// ==========================================
// SYSTEM BOOTSTRAP
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
    initTheme();
    resetIdleTimer();

    const token = sessionStorage.getItem('token');
    if (!token) { window.location.href = '/login'; return; }
    
    try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        currentUser = { empid: parseInt(payload.sub), role: payload.role };
        
        // Fetch full profile (Includes new Tier data)
        const meRes = await fetch('/api/users/me', { headers: { 'Authorization': `Bearer ${token}` } });
        if(meRes.ok) {
            const meData = await meRes.json();
            currentUser.id = meData.id;
            currentUser.dept_id = meData.dept_id;
            currentUser.tier = meData.tier;
        }

        if (currentUser.role === 'S.Admin' || (currentUser.role === 'Admin' && currentUser.dept_id === 4)) { 
            document.getElementById('nav-admin').classList.remove('hidden');
            activeHierarchyView = 'universal'; 
        }

        // Executive UI Identity Badge
        const existingBadge = document.getElementById('user-identity-badge');
        if (!existingBadge) {
            const badge = document.createElement('div');
            badge.id = 'user-identity-badge';
            badge.className = "fixed top-6 left-1/2 -translate-x-1/2 bg-slate-900 dark:bg-slate-800 text-white px-6 py-2.5 rounded-full text-xs font-black tracking-widest shadow-xl z-[100] border border-slate-700 flex items-center gap-4 backdrop-blur-md bg-opacity-95";
            badge.innerHTML = `
                <button onclick="toggleTheme()" class="hover:text-amber-400 transition-colors" title="Toggle Dark Mode">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"></path></svg>
                </button>
                <span class="text-slate-600">|</span>
                <span class="relative flex h-2.5 w-2.5"><span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span><span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span></span> 
                CMD: #${currentUser.empid} <span class="text-slate-600">|</span> TIER ${currentUser.tier || 1}
            `;
            document.body.appendChild(badge);
        }

        // Fetch Global Data Dependencies
        const headers = { 'Authorization': `Bearer ${token}` };
        const [deptRes, catRes] = await Promise.all([
            fetch('/api/users/departments', { headers }),
            fetch('/api/tickets/categories', { headers })
        ]);
        
        if (deptRes.ok) globalDepartments = await deptRes.json();
        if (catRes.ok) globalCategories = await catRes.json();

    } catch (e) { 
        console.error(e);
        logout(); 
    }
    
    loadView('home');
    if (pollingInterval) clearInterval(pollingInterval);
    pollingInterval = setInterval(() => fetchAndRenderTickets(true), 45000);
});

/**
 * CRONUS TICKETING SYSTEM - EXECUTIVE COMMAND CENTER v2
 * Part 2: Core Navigation & Tab Management
 */

async function loadView(view) {
    const viewport = document.getElementById('app-viewport');
    // Executive Loading State
    viewport.innerHTML = `
        <div class="flex flex-col items-center justify-center mt-32 space-y-4">
            <div class="relative w-16 h-16">
                <div class="absolute inset-0 border-4 border-indigo-200 dark:border-indigo-900/50 rounded-full"></div>
                <div class="absolute inset-0 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
            </div>
            <p class="text-xs font-black text-indigo-900 dark:text-indigo-400 uppercase tracking-widest animate-pulse">Establishing Connection...</p>
        </div>
    `;
    
    if (view === 'home') await renderHome(viewport);
    else if (view === 'raise') await renderRaiseTicket(viewport);
    else if (view === 'admin') await renderAdmin(viewport);
}

async function fetchAndRenderTickets(isSilent = false) {
    const searchInput = document.getElementById('ticket-search');
    const query = searchInput ? searchInput.value.trim() : '';
    // Fetching from the newly overhauled API
    const url = `/api/tickets/?page=${currentPage}&limit=${ITEMS_PER_PAGE}&tab=${activeTab}&view=${activeHierarchyView}&filter_state=${activeFilter}&sort_by=${activeSort}&search=${encodeURIComponent(query)}`;
    
    try {
        const response = await fetch(url, { headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` } });
        if(response.ok) {
            const data = await response.json();
            globalTickets = data.tickets; 
            applyFrontendRendering(data.tickets, data.total_count, isSilent);
        } else if (response.status === 401) { logout(); }
    } catch (e) { console.log("Fetch failed.", e); }
}

async function renderHome(viewport) {
    const selectArrow = `url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%23334155' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M6 8l4 4 4-4'/%3e%3c/svg%3e")`;

    let viewOptions = `<option value="standard" class="text-slate-900">Standard View</option>`;
    if (['Leader', 'Admin', 'S.Admin'].includes(currentUser.role)) viewOptions += `<option value="team" class="text-slate-900">Deep Team View</option>`; // Phase 2: Deep Team View
    if (['Admin', 'S.Admin'].includes(currentUser.role)) viewOptions += `<option value="global" class="text-slate-900">Global View</option>`;
    if (currentUser.role === 'S.Admin' || (currentUser.role === 'Admin' && currentUser.dept_id === 4)) viewOptions += `<option value="universal" class="text-slate-900">Universal View</option>`;

    let html = `
        <div class="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4 dark:text-white mt-4">
            <div>
                <h2 class="text-4xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-3">
                    <svg class="w-8 h-8 text-indigo-600 dark:text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"></path></svg>
                    Command Center
                </h2>
                <p class="text-xs font-bold text-slate-500 uppercase tracking-widest mt-2 ml-11">Real-Time Operations Dashboard</p>
            </div>
            <div class="relative w-full md:w-96 group">
                <svg class="absolute left-4 top-3.5 w-5 h-5 text-indigo-400 group-focus-within:text-indigo-600 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                <input type="text" id="ticket-search" onchange="resetPageAndFetch()" placeholder="Search ID, Subject, or Personnel..." class="w-full bg-white dark:bg-slate-900 dark:text-white border border-slate-200 dark:border-slate-800 rounded-2xl pl-12 pr-5 py-3.5 font-bold text-slate-700 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 shadow-sm transition-all">
            </div>
        </div>

        <!-- PHASE 2: Dynamic Tab Navigation -->
        <div class="flex gap-8 border-b-2 border-slate-100 dark:border-slate-800 mb-8 overflow-x-auto scrollbar-hide px-2">
            
            <button onclick="setTab('active')" class="whitespace-nowrap pb-4 text-sm font-black uppercase tracking-widest transition-all flex items-center gap-2 ${activeTab === 'active' ? 'border-b-4 border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'text-slate-400 hover:text-slate-600'}">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path></svg>
                Active Desk
            </button>
            
            <!-- PHASE 2: System Alerts Tab for Global Broadcasts -->
            <button onclick="setTab('alerts')" class="whitespace-nowrap pb-4 text-sm font-black uppercase tracking-widest transition-all flex items-center gap-2 ${activeTab === 'alerts' ? 'border-b-4 border-rose-500 text-rose-600 dark:text-rose-400' : 'text-slate-400 hover:text-slate-600'}">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"></path></svg>
                System Alerts
            </button>
    `;
    
    if (['Leader', 'Admin', 'S.Admin'].includes(currentUser.role)) {
        html += `
            <button onclick="setTab('approvals')" class="whitespace-nowrap pb-4 text-sm font-black uppercase tracking-widest transition-all flex items-center gap-2 ${activeTab === 'approvals' ? 'border-b-4 border-emerald-500 text-emerald-600 dark:text-emerald-400' : 'text-slate-400 hover:text-slate-600'}">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                Approval Queue
            </button>
        `;
    }
    
    html += `
            <button onclick="setTab('archive')" class="whitespace-nowrap pb-4 text-sm font-black uppercase tracking-widest transition-all flex items-center gap-2 ${activeTab === 'archive' ? 'border-b-4 border-slate-800 text-slate-800 dark:border-slate-500 dark:text-slate-300' : 'text-slate-400 hover:text-slate-600'}">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4"></path></svg>
                The Archive
            </button>
        </div>

        <div class="bg-slate-50 dark:bg-slate-800/50 p-5 rounded-2xl mb-8 flex flex-col lg:flex-row gap-4 items-center justify-between border border-slate-200 dark:border-slate-800">
            <div class="flex flex-col sm:flex-row gap-4 w-full lg:w-auto">
    `;

    if (['Leader', 'Admin', 'S.Admin'].includes(currentUser.role)) {
        html += `
                <div class="flex flex-col">
                    <label class="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Hierarchy Matrix</label>
                    <select id="ctrl-view" onchange="resetPageAndFetch()" style="background-image: ${selectArrow}; background-position: right 1rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 font-bold outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-48 shadow-sm cursor-pointer transition-all">
                        ${viewOptions}
                    </select>
                </div>`;
    }

    html += `
                <div class="flex flex-col">
                    <label class="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Filter State</label>
                    <select id="ctrl-filter" onchange="resetPageAndFetch()" style="background-image: ${selectArrow}; background-position: right 1rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 font-bold outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-48 shadow-sm cursor-pointer transition-all">
                        <option value="ALL">All Tickets</option>
                        <option value="OUTBOUND">My Transmissions</option>
                        <option value="OPEN">Unclaimed</option>
                        <option value="IN_PROGRESS">In Progress</option>
                        <option value="MY_CLAIMS">My Tasks</option>
                    </select>
                </div>
            </div>
            <div class="flex flex-col w-full lg:w-auto">
                <label class="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Sort By</label>
                <select id="ctrl-sort" onchange="resetPageAndFetch()" style="background-image: ${selectArrow}; background-position: right 1rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 font-bold outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-48 shadow-sm cursor-pointer transition-all">
                    <option value="date_desc">Newest First</option>
                    <option value="date_asc">Oldest First</option>
                    <option value="priority">Priority (Critical First)</option>
                    <option value="dept">Receiving Department</option>
                </select>
            </div>
        </div>

        <div id="ticket-grid" class="flex flex-col gap-8"></div>
        <div id="pagination-controls" class="mt-8 flex justify-center items-center gap-4"></div>
    `;
    viewport.innerHTML = html;
    
    if(document.getElementById('ctrl-view')) document.getElementById('ctrl-view').value = activeHierarchyView;
    document.getElementById('ctrl-filter').value = activeFilter;
    document.getElementById('ctrl-sort').value = activeSort;
    fetchAndRenderTickets(false); 
}

function setTab(tabName) { activeTab = tabName; currentPage = 1; loadView('home'); }
function resetPageAndFetch() {
    currentPage = 1; 
    if(document.getElementById('ctrl-view')) activeHierarchyView = document.getElementById('ctrl-view').value;
    activeFilter = document.getElementById('ctrl-filter').value;
    activeSort = document.getElementById('ctrl-sort').value;
    fetchAndRenderTickets(false);
}
function changePage(newPage) { currentPage = newPage; fetchAndRenderTickets(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }

/**
 * CRONUS TICKETING SYSTEM - EXECUTIVE COMMAND CENTER v2
 * Part 3: The Executive Ticket Renderer
 */

function applyFrontendRendering(tickets, totalCount, isSilent = false) {
    const container = document.getElementById('ticket-grid');
    const paginationContainer = document.getElementById('pagination-controls');
    if (!container) return;

    if (tickets.length === 0) {
        container.innerHTML = `
            <div class="flex flex-col items-center justify-center p-16 bg-slate-50 dark:bg-slate-900 rounded-[2rem] border-2 border-dashed border-slate-200 dark:border-slate-800 shadow-inner">
                <svg class="w-16 h-16 text-slate-300 dark:text-slate-700 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"></path></svg>
                <span class="text-slate-400 dark:text-slate-500 font-bold tracking-wide uppercase">Workspace is clear. No matching signals found.</span>
            </div>
        `;
        if (paginationContainer) paginationContainer.innerHTML = '';
        return;
    }

    let html = '';
    const now = new Date().getTime();

    // --- PHASE 2: ALERTS TAB ---
    if (activeTab === 'alerts') {
        html += buildSectionHTML("🚨 Global System Alerts", tickets, now, true, "bg-rose-50/50 dark:bg-rose-900/10 border-rose-200 dark:border-rose-900/50 shadow-lg ring-1 ring-rose-500/20");
    }
    // --- PHASE 2: APPROVALS TAB ---
    else if (activeTab === 'approvals') {
        const grps = { pending: { title: "⏳ Pending My Review", tickets: [] }, endorsed: { title: "✅ Endorsed by Me", tickets: [] } };
        tickets.forEach(t => {
            if (t.manager_approval === 'Pending') grps.pending.tickets.push(t);
            else if (t.manager_approval === 'Approved') grps.endorsed.tickets.push(t);
        });
        html += buildSectionHTML(grps.pending.title, grps.pending.tickets, now, true, "bg-amber-50/50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-900/50");
        html += buildSectionHTML(grps.endorsed.title, grps.endorsed.tickets, now, false, "bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800");

    } 
    // --- PHASE 2: ARCHIVE TAB ---
    else if (activeTab === 'archive') {
        const grps = { 
            res: { title: "✅ Resolved Successfully", tickets: [] }, 
            rej_hand: { title: "❌ Rejected by Handler", tickets: [] }, 
            rej_man: { title: "🚫 Rejected by Management", tickets: [] },
            aborted: { title: "🗑️ Aborted Transmissions", tickets: [] }
        };
        tickets.forEach(t => {
            if (t.status === 'Resolved') grps.res.tickets.push(t);
            else if (t.manager_approval === 'Rejected') grps.rej_man.tickets.push(t);
            else if (t.status === 'Rejected') grps.rej_hand.tickets.push(t);
            else if (t.status === 'Aborted') grps.aborted.tickets.push(t);
        });
        html += buildSectionHTML(grps.res.title, grps.res.tickets, now, false, "bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800");
        html += buildSectionHTML(grps.rej_hand.title, grps.rej_hand.tickets, now, false, "bg-rose-50/40 dark:bg-rose-900/20 border-rose-200 dark:border-rose-900/50");
        html += buildSectionHTML(grps.rej_man.title, grps.rej_man.tickets, now, false, "bg-rose-50/40 dark:bg-rose-900/20 border-rose-200 dark:border-rose-900/50");
        html += buildSectionHTML(grps.aborted.title, grps.aborted.tickets, now, false, "bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-75");

    } 
    // --- PHASE 2: ACTIVE DESK ---
    else {
        const bufferedTickets = [];
        const standardTickets = [];

        tickets.forEach(t => {
            let releaseStr = t.release_time;
            if (releaseStr && !releaseStr.endsWith('Z')) releaseStr += 'Z';
            const isBuffered = releaseStr && new Date(releaseStr).getTime() > now;
            
            // Strict isolation: Creators see their Drafts buffered. Managers see their Undo buffered.
            if (isBuffered && (t.creator_id === currentUser.id || t.manager_approver_id === currentUser.id)) {
                bufferedTickets.push(t);
            } else {
                standardTickets.push(t);
            }
        });

        if (bufferedTickets.length > 0) {
            html += buildSectionHTML("⏳ Transmission Buffer (Modifiable)", bufferedTickets, now, true, "bg-amber-50/80 dark:bg-amber-900/20 border-amber-300 ring-2 ring-amber-400 shadow-xl");
        }

        if (activeSort === 'priority') {
            const groups = {
                1: { title: "P1 Critical", style: "bg-rose-50/40 dark:bg-rose-900/20 border-rose-200 dark:border-rose-900/50", tickets: [] },
                2: { title: "P2 High", style: "bg-amber-50/40 dark:bg-amber-900/20 border-amber-200 dark:border-amber-900/50", tickets: [] },
                3: { title: "P3 Normal", style: "bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800", tickets: [] },
                4: { title: "P4 Low", style: "bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-95", tickets: [] },
                5: { title: "P5 Non-Urgent", style: "bg-slate-100 dark:bg-slate-900 border-slate-300 dark:border-slate-800 opacity-85", tickets: [] }
            };
            standardTickets.forEach(t => { if (groups[t.priority]) groups[t.priority].tickets.push(t); });
            for (let i = 1; i <= 5; i++) {
                if (groups[i].tickets.length > 0) html += buildSectionHTML(groups[i].title, groups[i].tickets, now, false, groups[i].style);
            }
        } 
        else if (activeSort === 'dept' && (activeHierarchyView === 'global' || activeHierarchyView === 'universal')) {
            const deptGroups = {};
            standardTickets.forEach(t => {
                const deptId = t.target_dept_id;
                if (!deptGroups[deptId]) {
                    const dName = globalDepartments.find(d => d.id === deptId)?.dept_name || `Department #${deptId}`;
                    deptGroups[deptId] = { title: `${escapeHTML(dName)} Desk`, tickets: [] };
                }
                deptGroups[deptId].tickets.push(t);
            });
            Object.keys(deptGroups).forEach(key => {
                html += buildSectionHTML(deptGroups[key].title, deptGroups[key].tickets, now, false, "bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800");
            });
        } 
        else {
            const titleText = activeSort === 'date_asc' ? "Oldest Signals" : "Latest Signals";
            html += buildSectionHTML(titleText, standardTickets, now, false, "bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800");
        }
    }
    
    if (!isSilent || container.innerHTML !== html) container.innerHTML = html;

    if (paginationContainer && !isSilent) {
        const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE);
        if (totalPages > 1) {
            let pagHtml = `
                <button ${currentPage === 1 ? 'disabled class="px-5 py-2.5 bg-slate-100 text-slate-400 rounded-xl cursor-not-allowed font-bold"' : `onclick="changePage(${currentPage - 1})" class="px-5 py-2.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-xl font-bold transition-colors"`}>&laquo; Prev</button>
                <span class="text-sm font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Page ${currentPage} of ${totalPages}</span>
                <button ${currentPage === totalPages ? 'disabled class="px-5 py-2.5 bg-slate-100 text-slate-400 rounded-xl cursor-not-allowed font-bold"' : `onclick="changePage(${currentPage + 1})" class="px-5 py-2.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-xl font-bold transition-colors"`}>Next &raquo;</button>
            `;
            paginationContainer.innerHTML = pagHtml;
        } else {
            paginationContainer.innerHTML = `<span class="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Showing all ${totalCount} results</span>`;
        }
    }
}

function buildSectionHTML(title, tickets, now, isPulse, baseStyle) {
    if (tickets.length === 0) return '';
    let out = `
        <div class="mb-6">
            <div class="mb-5 border-b border-slate-200 dark:border-slate-800 pb-3 flex items-center justify-between">
                <h3 class="text-xl font-black text-slate-800 dark:text-slate-200 uppercase tracking-widest ${isPulse ? 'text-amber-600 dark:text-amber-500 animate-pulse' : ''}">${title}</h3>
                <span class="text-[10px] font-black text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 shadow-sm uppercase tracking-widest">${tickets.length} Signal(s)</span>
            </div>
            <div class="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
    `;

    tickets.forEach(t => {
        let releaseStr = t.release_time;
        if (releaseStr && !releaseStr.endsWith('Z')) releaseStr += 'Z';
        const isBuffered = releaseStr && new Date(releaseStr).getTime() > now;
        
        const isClaimable = !t.handler_id && t.status === 'Open' && !isBuffered && !t.is_public_alert; 
        const isClaimedByOther = t.handler_id && t.handler_id !== currentUser.id;
        const statusColor = t.status === 'Open' ? 'text-rose-500' : (t.status === 'In-Progress' ? 'text-amber-500' : 'text-emerald-500');
        
        const creatorEmp = t.creator ? t.creator.empid : null;
        
        let sourceTag = '';
        if (t.is_public_alert) sourceTag = `<span class="px-2 py-1 bg-rose-100 dark:bg-rose-900/30 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 rounded-md text-[9px] font-black uppercase tracking-widest shadow-sm">Global Broadcast</span>`;
        else if (creatorEmp === currentUser.empid) sourceTag = `<span class="px-2 py-1 bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-800 rounded-md text-[9px] font-black uppercase tracking-widest shadow-sm">My Transmission</span>`;
        else if (t.target_dept_id === currentUser.dept_id) sourceTag = `<span class="px-2 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-md text-[9px] font-black uppercase tracking-widest shadow-sm">Dept Inbox</span>`;
        else sourceTag = `<span class="px-2 py-1 bg-slate-800 text-white rounded-md text-[9px] font-black uppercase tracking-widest shadow-sm">Team Hierarchy</span>`;

        let cardStyle = t.is_starred ? "bg-amber-50/30 dark:bg-amber-900/10 ring-2 ring-amber-400 border-transparent shadow-lg" : baseStyle;
        
        // --- PHASE 2: SLA BREACH ALERT ---
        // If ticket is Open, unassigned, and created more than 24 hours ago
        let createdStr = t.created_at;
        if (createdStr && !createdStr.endsWith('Z')) createdStr += 'Z';
        const isSLABreached = (t.status === 'Open' && !t.handler_id && (now - new Date(createdStr).getTime() > 86400000));
        
        if (isSLABreached && !t.is_public_alert) {
            cardStyle = "bg-rose-50 dark:bg-rose-900/20 ring-2 ring-rose-500 border-rose-500 shadow-lg shadow-rose-500/20 animate-pulse";
        }

        out += `
            <div class="p-6 rounded-3xl border ${cardStyle} hover:-translate-y-1 hover:shadow-xl transition-all duration-200 flex flex-col justify-between relative cursor-pointer group" onclick="openTicketModal(${t.id})">
                ${isBuffered ? `<div class="absolute -top-3 -right-3 z-20 bg-amber-500 text-white px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-xl flex items-center gap-1.5 border-2 border-white dark:border-slate-800"><span class="w-2 h-2 rounded-full bg-white animate-ping"></span><span class="live-timer" data-release="${t.release_time}">Calculating...</span></div>` : ''}
                ${isSLABreached ? `<div class="absolute -top-3 -left-3 z-20 bg-rose-600 text-white px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-xl flex items-center gap-1.5 border-2 border-white dark:border-slate-800">⚠️ SLA BREACH (>24H)</div>` : ''}
                
                <button onclick="event.stopPropagation(); toggleStar(${t.id}, ${!t.is_starred})" class="absolute top-6 right-6 z-10 focus:outline-none hover:scale-125 transition-transform">
                    ${t.is_starred ? `<svg class="w-6 h-6 text-amber-500 drop-shadow-md" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>` : `<svg class="w-6 h-6 text-slate-300 dark:text-slate-600 hover:text-amber-500 transition-colors" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"/></svg>`}
                </button>
                
                <div class="pr-10">
                    <div class="flex items-center gap-2 mb-4 flex-wrap">
                        ${getPriorityBadge(t.priority)}
                        ${sourceTag}
                        ${t.is_privatized ? `<span class="px-2 py-1 bg-slate-900 text-white rounded-md text-[9px] font-black uppercase tracking-widest flex items-center gap-1 shadow-sm"><svg class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"></path></svg> Privatized</span>` : ''}
                    </div>
                    <h3 class="text-xl font-black text-slate-900 dark:text-slate-100 mb-2 leading-tight tracking-tight">${escapeHTML(t.title)}</h3>
                    <p class="text-xs text-slate-500 dark:text-slate-400 font-medium mb-4 line-clamp-2">${escapeHTML(t.message)}</p>
                </div>
                
                <div class="flex items-end justify-between pt-4 border-t border-slate-200/80 dark:border-slate-800/80 mt-auto">
                    <div class="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-tighter">
                        <span class="text-slate-500 dark:text-slate-500">Sender: ${t.creator ? escapeHTML(t.creator.name) : 'System'}</span>
                        <span class="text-xs font-black ${statusColor} mt-1 drop-shadow-sm flex items-center gap-1">${t.status}</span>
                    </div>
                    ${isClaimable ? `<button onclick="event.stopPropagation(); claimTicket(${t.id})" class="bg-indigo-600 text-white px-5 py-2.5 rounded-xl text-xs font-black shadow-md hover:bg-indigo-700 hover:scale-105 active:scale-95 transition-all">Claim Task</button>` : (isClaimedByOther ? `<button disabled class="bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 px-5 py-2.5 rounded-xl text-xs font-black cursor-not-allowed opacity-50 border border-slate-200 dark:border-slate-700 flex items-center gap-1"><svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path></svg> Locked</button>` : '')}
                </div>
            </div>
        `;
    });
    out += `</div></div>`;
    return out;
}

/**
 * CRONUS TICKETING SYSTEM - EXECUTIVE COMMAND CENTER v2
 * Part 4: The Buffer Engine & Action Panels (Modal UI)
 */

function openTicketModal(id) {
    const t = globalTickets.find(x => x.id === id);
    if (!t) return;

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const existing = document.getElementById('ticket-modal');
    if (existing) existing.remove();

    // PHASE 2: Dynamic Category Mapping
    const categoryName = t.category ? escapeHTML(t.category.name) : 'Uncategorized';
    
    const creatorName = t.creator ? escapeHTML(t.creator.name) : 'System';
    const creatorEmp = t.creator ? t.creator.empid : '---';
    const handlerName = t.handler ? `${escapeHTML(t.handler.name)} (#${t.handler.empid})` : 'Unclaimed';
    
    const amIHandler = t.handler && t.handler.id === currentUser.id;
    const targetDept = globalDepartments.find(d => d.id === t.target_dept_id);
    const deptName = targetDept ? escapeHTML(targetDept.dept_name) : `Dept #${t.target_dept_id}`;
    
    const isHrOrSadmin = currentUser.role === 'S.Admin' || (currentUser.role === 'Admin' && currentUser.dept_id === 4);
    const isDeptAdmin = currentUser.role === 'Admin' && currentUser.dept_id === t.target_dept_id;
    const canAdminOverride = t.handler_id && (isHrOrSadmin || isDeptAdmin);

    // --- 1. ENDORSEMENT LOGIC ---
    let endorsementBadge = '';
    if (t.manager_approval === 'Approved') {
        endorsementBadge = `<span class="px-3 py-1 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 rounded-lg text-[10px] font-black uppercase tracking-widest border border-emerald-200 dark:border-emerald-800 shadow-sm flex items-center gap-1"><svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"></path></svg> Endorsed by ${t.manager_approver ? escapeHTML(t.manager_approver.name) : 'Manager'}</span>`;
    } else if (t.manager_approval === 'Rejected') {
        endorsementBadge = `<span class="px-3 py-1 bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-400 rounded-lg text-[10px] font-black uppercase tracking-widest border border-rose-200 dark:border-rose-800 shadow-sm flex items-center gap-1"><svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M6 18L18 6M6 6l12 12"></path></svg> Rejected by ${t.manager_approver ? escapeHTML(t.manager_approver.name) : 'Manager'}</span>`;
    } else if (t.manager_approval === 'Pending') {
        endorsementBadge = `<span class="px-3 py-1 bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 rounded-lg text-[10px] font-black uppercase tracking-widest border border-amber-200 dark:border-amber-800 shadow-sm animate-pulse flex items-center gap-1"><svg class="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg> Awaiting Endorsement</span>`;
    }

    const canEndorse = (t.manager_approver_id === currentUser.id || currentUser.role === 'S.Admin') && t.manager_approval === 'Pending' && t.status !== 'Aborted';
    
    let endorsementControls = '';
    if (canEndorse) {
        endorsementControls = `
            <div class="mb-6 p-6 bg-gradient-to-r from-slate-50 to-white dark:from-slate-800 dark:to-slate-900 border-2 border-indigo-100 dark:border-indigo-900/50 rounded-3xl flex flex-col md:flex-row items-center justify-between gap-4 shadow-sm">
                <div>
                    <h4 class="text-sm font-black text-indigo-900 dark:text-indigo-400 uppercase tracking-widest flex items-center gap-2"><svg class="w-5 h-5 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg> Managerial Review Required</h4>
                    <p class="text-[11px] text-slate-500 dark:text-slate-400 font-bold mt-1.5 tracking-wide">Route distance requirement met. Approve to release ticket to target department, or reject to archive instantly.</p>
                </div>
                <div class="flex w-full md:w-auto gap-3">
                    <button onclick="endorseTicket(${t.id}, 'Approved')" class="flex-1 md:flex-none bg-emerald-500 text-white px-8 py-3.5 rounded-xl text-xs font-black hover:bg-emerald-600 active:scale-95 transition-all shadow-md">Approve</button>
                    <button onclick="endorseTicket(${t.id}, 'Rejected')" class="flex-1 md:flex-none bg-rose-500 text-white px-8 py-3.5 rounded-xl text-xs font-black hover:bg-rose-600 active:scale-95 transition-all shadow-md">Reject</button>
                </div>
            </div>
        `;
    }

    // --- 2. ADMIN OVERRIDE CONTROLS (Ghost & Broadcast) ---
    let adminControls = '';
    const canBroadcast = !t.is_public_alert && t.status !== 'Draft' && t.status !== 'Aborted' && (isHrOrSadmin || isDeptAdmin);
    
    if ((t.is_privatized && (isHrOrSadmin || isDeptAdmin)) || canBroadcast) {
        adminControls = `<div class="mb-6 flex flex-col gap-3">`;
        
        if (t.is_privatized && (isHrOrSadmin || isDeptAdmin)) {
            adminControls += `
                <div class="p-5 bg-slate-900 text-white rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 border border-slate-700 shadow-lg relative overflow-hidden">
                    <div class="absolute top-0 left-0 w-1.5 bg-emerald-400 h-full"></div>
                    <div class="pl-3">
                        <h4 class="text-xs font-black uppercase tracking-widest text-emerald-400 flex items-center gap-2"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg> Admin Override: Ghost Protocol</h4>
                        <p class="text-[10px] text-slate-400 font-medium mt-1">This signal is currently hidden. De-privatize it to route it to the standard department queue.</p>
                    </div>
                    <button onclick="deprivatize(${t.id})" class="w-full sm:w-auto bg-white text-slate-900 px-6 py-2.5 rounded-xl text-xs font-black hover:bg-slate-200 transition-colors shadow-sm">De-Privatize</button>
                </div>
            `;
        }
        
        if (canBroadcast) {
            adminControls += `
                <div class="p-5 bg-rose-50 dark:bg-rose-900/10 text-rose-900 dark:text-rose-100 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 border border-rose-200 dark:border-rose-900/50 shadow-sm relative overflow-hidden">
                    <div class="absolute top-0 left-0 w-1.5 bg-rose-500 h-full"></div>
                    <div class="pl-3">
                        <h4 class="text-xs font-black uppercase tracking-widest text-rose-600 dark:text-rose-400 flex items-center gap-2"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"></path></svg> Admin Override: Global Broadcast</h4>
                        <p class="text-[10px] text-rose-700/70 dark:text-rose-300/70 font-bold mt-1">Promote this to a System Alert. It will become visible to all employees.</p>
                    </div>
                    <button onclick="broadcastTicket(${t.id})" class="w-full sm:w-auto bg-rose-600 text-white px-6 py-2.5 rounded-xl text-xs font-black hover:bg-rose-700 transition-colors shadow-sm">Promote to Alert</button>
                </div>
            `;
        }
        adminControls += `</div>`;
    }

    // --- 3. COMMENT THREAD ---
    let commentsHtml = '<div class="space-y-5 mb-6 max-h-64 overflow-y-auto pr-4 flex flex-col custom-scrollbar">';
    if (t.comments && t.comments.length > 0) {
        t.comments.forEach(c => {
            const isMe = c.author && c.author.empid === currentUser.empid;
            const authorName = c.author ? escapeHTML(c.author.name) : 'System Generated';
            const dateStr = new Date(c.timestamp).toLocaleString([], {month: 'short', day: 'numeric', hour: '2-digit', minute:'2-digit'});

            if (isMe) {
                commentsHtml += `
                    <div class="self-end max-w-[85%]">
                        <div class="flex items-baseline justify-end gap-2 mb-1.5">
                            <span class="text-[9px] font-bold text-slate-400">${dateStr}</span>
                            <span class="text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400">You</span>
                        </div>
                        <div class="bg-indigo-600 text-white p-4 rounded-2xl rounded-tr-sm shadow-md text-sm font-medium">${escapeHTML(c.message)}</div>
                    </div>
                `;
            } else {
                commentsHtml += `
                    <div class="self-start max-w-[85%]">
                        <div class="flex items-baseline gap-2 mb-1.5">
                            <span class="text-[10px] font-black uppercase tracking-widest text-slate-500">${authorName}</span>
                            <span class="text-[9px] font-bold text-slate-400">${dateStr}</span>
                        </div>
                        <div class="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 p-4 rounded-2xl rounded-tl-sm shadow-sm text-sm font-medium border border-slate-200/80 dark:border-slate-700">${escapeHTML(c.message)}</div>
                    </div>
                `;
            }
        });
    } else {
        commentsHtml += `<div class="flex flex-col items-center justify-center py-8 bg-slate-50/50 dark:bg-slate-800/50 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700"><svg class="w-8 h-8 text-slate-300 dark:text-slate-600 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418-4.03-8 9-8s9 3.582 9 8z"></path></svg><p class="text-xs text-slate-400 font-bold uppercase tracking-widest">No updates logged yet.</p></div>`;
    }
    commentsHtml += '</div>';
    
    if (amIHandler && !t.is_public_alert) {
        commentsHtml += `
            <div class="flex gap-3 mt-4">
                <input type="text" id="new-comment-input" placeholder="Type an update..." class="flex-1 bg-slate-50 dark:bg-slate-900 dark:text-white border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-3.5 font-bold text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all">
                <button onclick="postComment(${t.id})" class="bg-indigo-600 text-white px-8 py-3.5 rounded-xl font-black hover:bg-indigo-700 transition-all shadow-md active:scale-95 flex items-center gap-2"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"></path></svg> Send</button>
            </div>
        `;
    }

    // --- 4. THE ACTION BAR LOGIC ---
    const now = new Date().getTime();
    let releaseStr = t.release_time;
    if (releaseStr && !releaseStr.endsWith('Z')) releaseStr += 'Z';
    const releaseTime = releaseStr ? new Date(releaseStr).getTime() : null;
    const isBuffered = releaseTime && releaseTime > now;
    
    // Strict isolation: Buffer UI only shows for the user currently holding the time-lock
    const isMyBuffer = isBuffered && (t.creator_id === currentUser.id || t.manager_approver_id === currentUser.id); 

    let bottomActionBar = '';

    if (isMyBuffer) {
        // --- THE BUFFER ENGINE UI ---
        const isCreator = t.creator_id === currentUser.id;
        bottomActionBar = `
            <div class="bg-amber-50 dark:bg-amber-900/20 border-t-4 border-amber-400 rounded-b-[2rem] p-8 -mx-8 -mb-8 mt-8 shadow-inner">
                <div class="flex items-center justify-between mb-6">
                    <h4 class="text-amber-800 dark:text-amber-500 font-black uppercase tracking-widest text-sm flex items-center gap-2">
                        <svg class="animate-spin w-5 h-5" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                        Transmission Buffer Active
                    </h4>
                    <span class="bg-white dark:bg-slate-800 text-amber-600 px-3 py-1.5 rounded-md text-xs font-black shadow-sm border border-amber-200 dark:border-slate-700 flex items-center gap-2">
                        <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg> 
                        <span class="live-timer" data-release="${t.release_time}">Calculating...</span>
                    </span>
                </div>
                
                ${isCreator ? `
                <div class="grid gap-4 mb-6">
                    <input type="text" id="edit-title" value="${escapeHTML(t.title)}" class="w-full bg-white dark:bg-slate-900 dark:text-white border border-amber-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-sm">
                    <textarea id="edit-msg" rows="4" class="w-full bg-white dark:bg-slate-900 dark:text-white border border-amber-200 dark:border-slate-700 rounded-xl px-5 py-4 font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-sm resize-none">${escapeHTML(t.message)}</textarea>
                </div>
                ` : ''}

                <div class="flex flex-col sm:flex-row justify-between items-center gap-4">
                    ${isCreator ? `
                    <button onclick="abortTicket(${t.id})" class="w-full sm:w-auto bg-white dark:bg-slate-800 text-rose-600 border-2 border-rose-200 dark:border-rose-900/50 px-6 py-3.5 rounded-xl font-black hover:bg-rose-50 dark:hover:bg-slate-700 transition-all shadow-sm flex items-center justify-center gap-2">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg> Abort
                    </button>
                    <button onclick="saveBufferedEdits(${t.id}, ${t.priority})" class="w-full sm:w-auto bg-amber-500 text-white px-6 py-3.5 rounded-xl font-black hover:bg-amber-600 transition-all shadow-md flex items-center justify-center gap-2">
                        Save Edits
                    </button>
                    ` : '<div class="text-[10px] font-black text-amber-600 uppercase tracking-widest">Managerial Undo Window Active</div>'}
                    
                    <button onclick="bypassBuffer(${t.id})" class="w-full sm:w-auto bg-slate-900 text-white px-8 py-3.5 rounded-xl font-black hover:bg-black transition-all shadow-md flex items-center justify-center gap-2 ml-auto">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M13 10V3L4 14h7v7l9-11h-7z"></path></svg> Send Now
                    </button>
                </div>
            </div>
        `;
    } else if (t.is_public_alert) {
        // --- THE PUBLIC IMPACT TRACKER UI ---
        const myImpact = t.impacts ? t.impacts.find(i => i.user_id === currentUser.id) : false;
        bottomActionBar = `
            <div class="border-t-4 border-rose-500 mt-8 bg-rose-50/50 dark:bg-rose-900/10 -mx-8 -mb-8 p-8 rounded-b-[2rem]">
                <div class="flex flex-col md:flex-row items-center justify-between gap-6">
                    <div>
                        <h4 class="text-sm font-black text-rose-700 dark:text-rose-400 uppercase tracking-widest">Data Analytics Engine</h4>
                        <p class="text-xs text-rose-600/70 dark:text-rose-400/70 font-bold mt-1">Currently tracking <strong>${t.impacts ? t.impacts.length : 0}</strong> affected personnel.</p>
                    </div>
                    ${myImpact ? 
                        `<div class="px-6 py-3.5 bg-rose-200/50 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300 rounded-xl font-black text-sm flex items-center gap-2 border border-rose-300 dark:border-rose-800"><svg class="w-5 h-5 text-rose-500" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg> Impact Registered</div>` :
                        `<button onclick="logImpact(${t.id})" class="w-full md:w-auto bg-rose-600 text-white px-8 py-3.5 rounded-xl font-black hover:bg-rose-700 active:scale-95 transition-all shadow-md flex items-center justify-center gap-2"><svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg> Report as Affected</button>`
                    }
                </div>
            </div>
        `;
    } else {
        // --- STANDARD WORKFLOW UI ---
        const selectArrow = `url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%23334155' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M6 8l4 4 4-4'/%3e%3c/svg%3e")`;
        
        bottomActionBar = `
            <div class="border-t border-slate-200 dark:border-slate-700 mt-8 bg-slate-50/80 dark:bg-slate-800/80 -mx-8 -mb-8 p-8 rounded-b-[2rem]">
                <div class="flex flex-col md:flex-row items-end justify-between gap-6">
                    
                    <div class="flex flex-col gap-4 w-full md:w-auto">
                        <div class="flex flex-col gap-1.5">
                            <label class="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Master Status:</label>
                            <select id="modal-status-select" onchange="toggleSubStatusInput()" style="background-image: ${selectArrow}; background-position: right 1rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none bg-white dark:bg-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-3 font-bold outline-none focus:ring-2 focus:ring-indigo-500 text-slate-800 shadow-sm cursor-pointer w-full sm:w-72">
                                <option value="Open" ${t.status === 'Open' ? 'selected' : ''}>Open</option>
                                <option value="In-Progress" ${t.status === 'In-Progress' ? 'selected' : ''}>In-Progress</option>
                                <option value="Resolved" ${t.status === 'Resolved' ? 'selected' : ''}>Resolved</option>
                                <option value="Rejected" ${t.status === 'Rejected' ? 'selected' : ''}>Rejected</option>
                            </select>
                        </div>
                        
                        <div id="sub-status-container" class="flex flex-col gap-3 w-full sm:w-72 ${['In-Progress', 'Resolved'].includes(t.status) ? '' : 'hidden'}">
                            <select id="modal-sub-preset" onchange="syncSubStatus()" style="background-image: ${selectArrow}; background-position: right 1rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none bg-white dark:bg-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-3 text-sm font-bold text-slate-600 outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm cursor-pointer">
                                <option value="">-- Sub-Status Preset --</option>
                                <option value="Waiting on Approval">Waiting on Approval</option>
                                <option value="Design and planning">Design and planning</option>
                                <option value="Working">Working</option>
                                <option value="On Hold">On Hold</option>
                                <option value="Pending">Pending</option>
                                <option value="Dropped">Dropped</option>
                                <option value="Completed">Completed</option>
                            </select>
                            <input type="text" id="modal-sub-status" placeholder="Or type custom text..." value="${escapeHTML(t.sub_status) || ''}" class="bg-white dark:bg-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-3 text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm transition-all">
                        </div>
                    </div>
                    
                    <div class="flex flex-col sm:flex-row gap-4 w-full md:w-auto mt-4 md:mt-0">
                        ${canAdminOverride ? `<button onclick="releaseClaim(${t.id})" class="w-full sm:w-auto bg-white dark:bg-slate-800 text-rose-600 border border-rose-200 dark:border-rose-900/50 px-8 py-3.5 rounded-xl font-black hover:bg-rose-50 dark:hover:bg-slate-700 transition-all shadow-sm">Release Claim</button>` : ''}
                        <button onclick="updateTicketStatus(${t.id})" class="w-full sm:w-auto bg-slate-900 dark:bg-indigo-600 text-white px-10 py-3.5 rounded-xl font-black hover:bg-black dark:hover:bg-indigo-700 transition-all shadow-md active:scale-95 flex items-center justify-center gap-2"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"></path></svg> Save Status</button>
                    </div>
                </div>
            </div>
        `;
    }

    // --- MAIN MODAL WRAPPER ---
    const modalHtml = `
    <div id="ticket-modal" class="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-slate-900/80 backdrop-blur-md" onclick="closeModal(event)">
        <div class="bg-white dark:bg-slate-900 rounded-[2rem] w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 sm:p-10 shadow-2xl relative border border-slate-100 dark:border-slate-800 custom-scrollbar" onclick="event.stopPropagation()">
            <button onclick="closeModal(null, true)" class="absolute top-6 right-6 text-slate-400 hover:text-rose-500 transition-colors font-black text-2xl hover:scale-110 bg-slate-100 dark:bg-slate-800 w-10 h-10 rounded-full flex items-center justify-center shadow-sm">✕</button>
            
            <div class="flex flex-col md:flex-row justify-between items-start mb-8 gap-4 pr-14">
                <div class="flex flex-wrap gap-2 items-center">
                    <span class="px-3 py-1 bg-slate-900 text-white rounded-lg text-[10px] font-black uppercase tracking-widest shadow-sm">#TKT-${t.id}</span>
                    <span class="px-3 py-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg text-[10px] font-black uppercase tracking-widest border border-slate-200 dark:border-slate-700 shadow-sm">${categoryName}</span>
                    <span class="px-3 py-1 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 rounded-lg text-[10px] font-black uppercase tracking-widest border border-indigo-100 dark:border-indigo-800 flex items-center gap-1 shadow-sm">Route: ${deptName}</span>
                    ${endorsementBadge}
                    ${t.is_privatized ? `<span class="px-3 py-1 bg-slate-900 text-white rounded-lg text-[10px] font-black uppercase tracking-widest flex items-center gap-1 shadow-sm"><svg class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"></path></svg> Privatized</span>` : ''}
                    ${t.is_public_alert ? `<span class="px-3 py-1 bg-rose-600 text-white rounded-lg text-[10px] font-black uppercase tracking-widest shadow-sm">🚨 Global Alert</span>` : ''}
                </div>
                <div class="text-left md:text-right border-l-4 md:border-l-0 md:border-r-4 border-indigo-500 pl-4 md:pr-4">
                    <p class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Transmitter</p>
                    <p class="text-base font-black text-slate-900 dark:text-white">${creatorName} <span class="text-slate-400 text-sm">#${creatorEmp}</span></p>
                </div>
            </div>

            ${endorsementControls}
            ${adminControls}

            <h2 class="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white mb-6 leading-tight tracking-tight">${escapeHTML(t.title)}</h2>
            <div class="bg-slate-50 dark:bg-slate-800/50 p-6 rounded-2xl mb-8 text-slate-800 dark:text-slate-200 whitespace-pre-wrap font-medium border border-slate-200/60 dark:border-slate-700 leading-relaxed text-base shadow-inner">${escapeHTML(t.message)}</div>

            <div class="flex flex-wrap items-center justify-between mb-8 gap-4 bg-white dark:bg-slate-800 p-5 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-sm">
                <div>
                    <p class="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1 flex items-center gap-1"><svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path></svg> Current Handler</p>
                    <p class="text-base font-black text-indigo-900 dark:text-indigo-300">${handlerName}</p>
                </div>
                ${t.attachment_path ? `
                    <a href="/${t.attachment_path}" target="_blank" class="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800 rounded-xl hover:bg-indigo-100 dark:hover:bg-indigo-900/50 font-bold text-sm transition-colors shadow-sm">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13"></path></svg> View Attachment
                    </a>
                ` : '<span class="text-[10px] font-bold uppercase tracking-widest text-slate-400 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-1.5 rounded-md">No Media Attached</span>'}
            </div>

            <div class="mb-4">
                <h3 class="text-xs font-black text-slate-400 mb-4 uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 flex items-center gap-2"><svg class="w-4 h-4 text-slate-300 dark:text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418-4.03-8 9-8s9 3.582 9 8z"></path></svg> Communication Thread</h3>
                ${commentsHtml}
            </div>
            
            ${bottomActionBar}
        </div>
    </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);
    
    // Inject Custom Scrollbar CSS if not exists
    if(!document.getElementById('custom-scroll-style')) {
        const style = document.createElement('style');
        style.id = 'custom-scroll-style';
        style.innerHTML = `
            .custom-scrollbar::-webkit-scrollbar { width: 6px; }
            .custom-scrollbar::-webkit-scrollbar-track { background: transparent; border-radius: 10px; }
            .custom-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 10px; }
            .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
            .dark .custom-scrollbar::-webkit-scrollbar-thumb { background: #475569; }
        `;
        document.head.appendChild(style);
    }
}

function syncSubStatus() {
    const preset = document.getElementById('modal-sub-preset').value;
    if (preset) document.getElementById('modal-sub-status').value = preset;
}

function closeModal(e, force = false) {
    if (force || e.target.id === 'ticket-modal') {
        const mod = document.getElementById('ticket-modal');
        if(mod) mod.remove();
        document.body.style.overflow = 'auto'; 
        document.documentElement.style.overflow = 'auto'; 
    }
}

function toggleSubStatusInput() {
    const status = document.getElementById('modal-status-select').value;
    const container = document.getElementById('sub-status-container');
    if (status === 'In-Progress' || status === 'Resolved') container.classList.remove('hidden');
    else {
        container.classList.add('hidden');
        document.getElementById('modal-sub-status').value = ''; 
        document.getElementById('modal-sub-preset').value = ''; 
    }
}

/**
 * CRONUS TICKETING SYSTEM - EXECUTIVE COMMAND CENTER v2
 * Part 5: Form Handling & Category Control Matrix
 */

async function renderRaiseTicket(viewport) {
    // PHASE 2: Group active categories by Department for the dynamic dropdown
    const activeCategories = globalCategories.filter(c => c.is_active);
    let categoryOptions = '<option value="">-- Select a Classification --</option>';
    
    const grouped = {};
    activeCategories.forEach(c => {
        if (!grouped[c.dept_id]) grouped[c.dept_id] = [];
        grouped[c.dept_id].push(c);
    });
    
    Object.keys(grouped).forEach(deptId => {
        const deptName = globalDepartments.find(d => d.id == deptId)?.dept_name || `Department #${deptId}`;
        categoryOptions += `<optgroup label="${escapeHTML(deptName)} Routing">`;
        grouped[deptId].forEach(c => {
            categoryOptions += `<option value="${c.id}">${escapeHTML(c.name)}</option>`;
        });
        categoryOptions += `</optgroup>`;
    });

    const selectArrow = `url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%23334155' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M6 8l4 4 4-4'/%3e%3c/svg%3e")`;

    viewport.innerHTML = `
        <div class="max-w-2xl mx-auto bg-white dark:bg-slate-900 p-10 rounded-[3rem] border border-slate-100 dark:border-slate-800 shadow-xl relative overflow-hidden">
            <div class="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-indigo-500 to-purple-500"></div>
            <h2 class="text-3xl font-black mb-8 text-slate-900 dark:text-white tracking-tight flex items-center gap-3">
                <svg class="w-8 h-8 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"></path></svg>
                Transmit New Request
            </h2>
            <form id="ticket-form" class="space-y-6 relative z-10">
                
                <div class="flex flex-col gap-1.5">
                    <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Routing Category (Dictates Approval Chain)</label>
                    <select id="t-category" required style="background-image: ${selectArrow}; background-position: right 1.2rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none w-full bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-2xl px-5 py-4 focus:ring-4 focus:ring-indigo-500/20 font-bold text-slate-800 dark:text-slate-200 outline-none transition-all cursor-pointer shadow-sm">
                        ${categoryOptions}
                    </select>
                </div>
                
                <div class="flex flex-col gap-1.5">
                    <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Brief Subject</label>
                    <input type="text" id="t-title" placeholder="e.g. Server Unresponsive" required class="bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-2xl px-5 py-4 font-bold outline-none focus:ring-4 focus:ring-indigo-500/20 transition-all text-slate-800 dark:text-slate-200 shadow-sm">
                </div>
                
                <div>
                    <label class="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 ml-1">Priority Level</label>
                    <select id="raise-priority" required style="background-image: ${selectArrow}; background-position: right 1.2rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none w-full bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-2xl px-5 py-4 font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-4 focus:ring-indigo-500/20 transition-all cursor-pointer shadow-sm">
                        <option value="1">1 - Critical (System Down)</option>
                        <option value="2">2 - High (Severe Impact)</option>
                        <option value="3" selected>3 - Normal (Standard Request)</option>
                        <option value="4">4 - Low (Minor Issue)</option>
                        <option value="5">5 - Non-Urgent (Enhancement)</option>
                    </select>
                </div>
                
                <div class="flex items-center gap-4 p-5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl relative group hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors shadow-sm cursor-pointer" onclick="document.getElementById('t-privatize').click()">
                    <input type="checkbox" id="t-privatize" onclick="event.stopPropagation()" class="w-6 h-6 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer">
                    <div>
                        <label class="text-sm font-black text-slate-900 dark:text-white cursor-pointer flex items-center gap-2 uppercase tracking-widest">Ghost Protocol (Privatized Route) <svg class="w-4 h-4 text-indigo-400 cursor-help" fill="none" stroke="currentColor" viewBox="0 0 24 24" title="Activating this will hide the ticket from Standard Technicians in the receiving department. Only Admins will see it."><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg></label>
                        <p class="text-[11px] text-slate-500 dark:text-slate-400 font-bold tracking-wide mt-0.5">Admin eyes only. Standard technicians cannot claim or view.</p>
                    </div>
                </div>

                <div class="flex flex-col gap-1.5">
                    <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Detailed Requirement</label>
                    <textarea id="t-msg" rows="6" placeholder="Describe the issue in detail (Max 250 words)..." required class="w-full bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-2xl px-5 py-4 font-medium text-slate-700 dark:text-slate-300 outline-none resize-none focus:ring-4 focus:ring-indigo-500/20 transition-all shadow-sm"></textarea>
                </div>
                
                <div class="p-5 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors">
                    <div class="flex items-center gap-2 text-[11px] font-black text-slate-500 uppercase tracking-widest"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13"></path></svg> Attach Media (Max 25MB)</div>
                    <input type="file" id="t-file" class="w-full sm:w-auto text-xs font-bold text-indigo-600 dark:text-indigo-400 file:mr-4 file:py-2.5 file:px-5 file:rounded-xl file:border-0 file:bg-indigo-50 dark:file:bg-indigo-900/30 file:text-indigo-700 dark:file:text-indigo-300 hover:file:bg-indigo-100 cursor-pointer transition-colors">
                </div>
                
                <button type="submit" class="w-full bg-slate-900 dark:bg-indigo-600 text-white py-5 rounded-2xl font-black text-lg hover:bg-black dark:hover:bg-indigo-700 active:scale-95 transition-all shadow-lg flex justify-center items-center gap-3 mt-4">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"></path></svg> INITIALIZE TRANSMISSION
                </button>
            </form>
        </div>
    `;
    
    document.getElementById('ticket-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const formData = new FormData();
        // PHASE 2 API Updates: Removed target_dept_id and issue_type. Added category_id.
        formData.append('category_id', document.getElementById('t-category').value);
        formData.append('title', document.getElementById('t-title').value);
        formData.append('message', document.getElementById('t-msg').value);
        formData.append('priority', document.getElementById('raise-priority').value);
        formData.append('is_privatized', document.getElementById('t-privatize').checked ? 'true' : 'false');
        if (document.getElementById('t-file').files[0]) formData.append('file', document.getElementById('t-file').files[0]);
        
        const res = await fetch('/api/tickets/', { method: 'POST', headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` }, body: formData });
        if (res.ok) {
            alert("Signal Transmitted. You have 3 minutes to modify or abort before it reaches the approval chain.");
            loadView('home'); 
        } else { const err = await res.json(); alert(`Transmission Failed: ${err.detail}`); }
    });
}

async function renderAdmin(viewport) {
    const selectArrow = `url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%23334155' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M6 8l4 4 4-4'/%3e%3c/svg%3e")`;

    const res = await fetch('/api/users/departments');
    const depts = await res.json();
    let deptOptions = depts.map(d => `<option value="${d.id}">${escapeHTML(d.dept_code)} - ${escapeHTML(d.dept_name)}</option>`).join('');

    // PHASE 2: Category Matrix Logic
    const isDeptAdmin = currentUser.role === 'Admin';
    let catDeptOptions = '';
    if (isDeptAdmin) {
        const myDept = depts.find(d => d.id === currentUser.dept_id);
        catDeptOptions = `<option value="${myDept.id}" selected>${escapeHTML(myDept.dept_name)} (Locked)</option>`;
    } else {
        catDeptOptions = `<option value="">-- Select Target Department --</option>${deptOptions}`;
    }

    let existingCategoriesHtml = '<div class="space-y-3 max-h-64 overflow-y-auto pr-2 custom-scrollbar">';
    const visibleCats = isDeptAdmin ? globalCategories.filter(c => c.dept_id === currentUser.dept_id) : globalCategories;
    
    if (visibleCats.length === 0) {
        existingCategoriesHtml += `<p class="text-xs text-slate-500 font-bold uppercase tracking-widest text-center py-4">No categories configured.</p>`;
    } else {
        visibleCats.forEach(c => {
            const deptName = depts.find(d => d.id === c.dept_id)?.dept_code || `ID:${c.dept_id}`;
            existingCategoriesHtml += `
                <div class="flex items-center justify-between p-4 rounded-xl border ${c.is_active ? 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700' : 'bg-slate-50 dark:bg-slate-900 border-rose-200 dark:border-rose-900/50 opacity-70'} shadow-sm">
                    <div>
                        <h4 class="font-black text-sm text-slate-900 dark:text-white">${escapeHTML(c.name)}</h4>
                        <p class="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-1">Route: ${deptName} | Distance: ${c.approval_distance} Step(s)</p>
                    </div>
                    <button onclick="toggleCategoryStatus(${c.id}, ${!c.is_active})" class="px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-colors ${c.is_active ? 'bg-rose-100 text-rose-700 hover:bg-rose-200 dark:bg-rose-900/30 dark:text-rose-400' : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400'}">
                        ${c.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                </div>
            `;
        });
    }
    existingCategoriesHtml += '</div>';

    viewport.innerHTML = `
        <div class="mb-8"><h2 class="text-4xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-3"><svg class="w-8 h-8 text-indigo-600 dark:text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg> System Control Matrix</h2></div>
        
        <div class="grid gap-8 lg:grid-cols-2">
            
            <!-- PHASE 2: Category Control Matrix -->
            <div class="bg-white dark:bg-slate-900 p-8 rounded-[2rem] border border-slate-100 dark:border-slate-800 shadow-md lg:col-span-2">
                <h3 class="text-xl font-black mb-2 flex items-center gap-2 text-indigo-900 dark:text-indigo-400 uppercase tracking-widest"><svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2"></path></svg> Routing Category Engine</h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400 mb-6 font-bold uppercase tracking-widest ml-7">Configure the distance-based routing algorithms for incoming tickets.</p>
                
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    <!-- Builder Form -->
                    <form id="category-form" class="space-y-4 bg-slate-50 dark:bg-slate-800/50 p-6 rounded-2xl border border-slate-200 dark:border-slate-700">
                        <h4 class="font-black text-sm uppercase tracking-widest text-slate-700 dark:text-slate-300 mb-4">Build New Rule</h4>
                        <input type="text" id="cat-name" placeholder="Category Name (e.g. Hardware Request)" required class="w-full bg-white dark:bg-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-indigo-500 outline-none transition-all shadow-sm">
                        <select id="cat-dept" ${isDeptAdmin ? 'disabled' : 'required'} style="background-image: ${selectArrow}; background-position: right 1rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none w-full bg-white dark:bg-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-indigo-500 outline-none transition-all cursor-pointer shadow-sm disabled:opacity-50">
                            ${catDeptOptions}
                        </select>
                        <select id="cat-distance" required style="background-image: ${selectArrow}; background-position: right 1rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none w-full bg-white dark:bg-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-indigo-500 outline-none transition-all cursor-pointer shadow-sm">
                            <option value="">-- Approval Distance (Chain of Command) --</option>
                            <option value="0">0 Steps (Direct to Target Desk)</option>
                            <option value="1">1 Step (Requires Direct Manager Approval)</option>
                            <option value="2">2 Steps (Requires Director/Level 2 Approval)</option>
                            <option value="3">3 Steps (Requires VP/Level 3 Approval)</option>
                        </select>
                        <button type="submit" class="w-full bg-indigo-600 text-white py-4 rounded-xl font-black shadow-md hover:bg-indigo-700 transition-colors mt-2">Deploy Category Route</button>
                    </form>
                    
                    <!-- Existing Categories -->
                    <div class="bg-slate-50 dark:bg-slate-800/50 p-6 rounded-2xl border border-slate-200 dark:border-slate-700">
                        <h4 class="font-black text-sm uppercase tracking-widest text-slate-700 dark:text-slate-300 mb-4">Active Matrix</h4>
                        ${existingCategoriesHtml}
                    </div>
                </div>
            </div>

            <!-- Legacy Forms (Visual Polish Applied) -->
            <div class="bg-white dark:bg-slate-900 p-8 rounded-[2rem] border border-slate-100 dark:border-slate-800 shadow-md">
                <h3 class="text-xl font-black mb-6 flex items-center gap-2 text-indigo-900 dark:text-indigo-400 uppercase tracking-widest"><svg class="w-5 h-5 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"></path></svg> Register Department</h3>
                <form id="dept-form" class="space-y-4">
                    <input type="text" id="d-code" placeholder="Code (e.g. STR)" required class="w-full bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-indigo-500 outline-none transition-all shadow-sm">
                    <input type="text" id="d-name" placeholder="Full Name" required class="w-full bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-indigo-500 outline-none transition-all shadow-sm">
                    <button type="submit" class="w-full bg-slate-900 dark:bg-indigo-600 text-white py-4 rounded-xl font-black shadow-md hover:bg-black dark:hover:bg-indigo-700 transition-colors mt-2">Initialize Department</button>
                </form>
            </div>
            
            <div class="bg-white dark:bg-slate-900 p-8 rounded-[2rem] border border-slate-100 dark:border-slate-800 shadow-md">
                <h3 class="text-xl font-black mb-6 flex items-center gap-2 text-rose-900 dark:text-rose-400 uppercase tracking-widest"><svg class="w-5 h-5 text-rose-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path></svg> Account Security</h3>
                <form id="reset-form" class="flex flex-col sm:flex-row gap-3 mb-8 pb-8 border-b border-slate-100 dark:border-slate-800">
                    <input type="number" id="r-empid" placeholder="Target EMP ID" required class="w-full sm:w-1/3 bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3.5 font-bold focus:ring-2 focus:ring-rose-500 outline-none transition-all shadow-sm">
                    <input type="password" id="r-pass" placeholder="New Password" required class="w-full sm:w-1/3 bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3.5 font-bold focus:ring-2 focus:ring-rose-500 outline-none transition-all shadow-sm">
                    <button type="submit" class="w-full sm:w-1/3 bg-slate-900 dark:bg-slate-700 text-white rounded-xl font-black hover:bg-black transition-colors shadow-sm">Force Reset</button>
                </form>
                <form id="toggle-form" class="flex flex-col sm:flex-row gap-3">
                    <input type="number" id="t-empid" placeholder="Target EMP ID" required class="w-full sm:w-2/3 bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3.5 font-bold focus:ring-2 focus:ring-rose-500 outline-none transition-all shadow-sm">
                    <button type="submit" class="w-full sm:w-1/3 bg-rose-600 text-white rounded-xl font-black shadow-sm hover:bg-rose-700 transition-colors">Toggle Active Status</button>
                </form>
            </div>
            
            <div class="bg-white dark:bg-slate-900 p-8 rounded-[2rem] border border-slate-100 dark:border-slate-800 shadow-md lg:col-span-2">
                <h3 class="text-xl font-black mb-6 flex items-center gap-2 text-emerald-900 dark:text-emerald-400 uppercase tracking-widest"><svg class="w-5 h-5 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"></path></svg> Onboard New Personnel</h3>
                <form id="user-form" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    <input type="number" id="u-empid" placeholder="Employee ID" required class="bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-emerald-500 outline-none transition-all shadow-sm">
                    <input type="text" id="u-name" placeholder="Full Name" required class="bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-emerald-500 outline-none transition-all shadow-sm">
                    <input type="email" id="u-email" placeholder="Email" class="bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-emerald-500 outline-none transition-all shadow-sm">
                    
                    <select id="u-role" style="background-image: ${selectArrow}; background-position: right 1rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-emerald-500 outline-none transition-all cursor-pointer shadow-sm">
                        <option value="Standard">Role: Standard</option>
                        <option value="Leader">Role: Leader</option>
                        <option value="Admin">Role: Admin</option>
                        ${currentUser.role === 'S.Admin' ? `<option value="S.Admin">Role: S.Admin</option>` : ''}
                    </select>
                    
                    <!-- PHASE 2: Added User Tier for Distance Routing -->
                    <select id="u-tier" style="background-image: ${selectArrow}; background-position: right 1rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-emerald-500 outline-none transition-all cursor-pointer shadow-sm">
                        <option value="1">Tier 1 (Base Level)</option>
                        <option value="2">Tier 2 (Team Lead)</option>
                        <option value="3">Tier 3 (Manager)</option>
                        <option value="4">Tier 4 (Director)</option>
                        <option value="5">Tier 5 (Executive/Admin)</option>
                    </select>

                    <select id="u-dept" style="background-image: ${selectArrow}; background-position: right 1rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-emerald-500 outline-none transition-all cursor-pointer shadow-sm"><option value="">No Dept</option>${deptOptions}</select>
                    
                    <input type="number" id="u-report" placeholder="Reporting To (Internal ID)" class="bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-emerald-500 outline-none transition-all shadow-sm">
                    <input type="password" id="u-pass" placeholder="Initial Password" required class="bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-emerald-500 outline-none transition-all shadow-sm">
                    <button type="submit" class="bg-emerald-500 text-white py-4 rounded-xl font-black shadow-md hover:bg-emerald-600 transition-colors text-base flex items-center justify-center gap-2"><svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M13 10V3L4 14h7v7l9-11h-7z"></path></svg> Provision User</button>
                </form>
            </div>

            <div class="bg-white dark:bg-slate-900 p-8 rounded-[2rem] border border-slate-100 dark:border-slate-800 shadow-md lg:col-span-2">
                <h3 class="text-xl font-black mb-2 flex items-center gap-2 text-amber-900 dark:text-amber-400 uppercase tracking-widest"><svg class="w-5 h-5 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg> Update Personnel File</h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400 mb-6 font-bold uppercase tracking-widest ml-7">Enter Target ID, then ONLY fill the fields you wish to change.</p>
                <form id="edit-user-form" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    <input type="number" id="e-empid" placeholder="Target Employee ID (Required)" required class="lg:col-span-3 bg-amber-50 dark:bg-amber-900/20 border-2 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-400 placeholder-amber-700/50 dark:placeholder-amber-400/50 rounded-xl px-5 py-4 font-black focus:ring-2 focus:ring-amber-500 outline-none transition-all shadow-sm">
                    <input type="text" id="e-name" placeholder="New Full Name" class="bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-amber-500 outline-none transition-all shadow-sm">
                    <input type="email" id="e-email" placeholder="New Email" class="bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-amber-500 outline-none transition-all shadow-sm">
                    <input type="number" id="e-report" placeholder="New Reporting To (Internal ID)" class="bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-amber-500 outline-none transition-all shadow-sm">
                    
                    <select id="e-role" style="background-image: ${selectArrow}; background-position: right 1rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-amber-500 outline-none transition-all cursor-pointer shadow-sm">
                        <option value="">-- Change Role --</option>
                        <option value="Standard">Standard</option><option value="Leader">Leader</option><option value="Admin">Admin</option>
                        ${currentUser.role === 'S.Admin' ? `<option value="S.Admin">S.Admin</option>` : ''}
                    </select>
                    
                    <!-- PHASE 2: Update Tier -->
                    <select id="e-tier" style="background-image: ${selectArrow}; background-position: right 1rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-amber-500 outline-none transition-all cursor-pointer shadow-sm">
                        <option value="">-- Change Tier --</option>
                        <option value="1">Tier 1</option><option value="2">Tier 2</option><option value="3">Tier 3</option><option value="4">Tier 4</option><option value="5">Tier 5</option>
                    </select>

                    <select id="e-dept" style="background-image: ${selectArrow}; background-position: right 1rem center; background-repeat: no-repeat; background-size: 1.5em 1.5em;" class="appearance-none bg-slate-50 dark:bg-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4 font-bold focus:ring-2 focus:ring-amber-500 outline-none transition-all cursor-pointer shadow-sm"><option value="">-- Change Dept --</option>${deptOptions}</select>
                    
                    <button type="submit" class="lg:col-span-3 bg-amber-500 text-white py-4 rounded-xl font-black mt-2 shadow-md hover:bg-amber-600 transition-colors text-base flex items-center justify-center gap-2"><svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg> Commit Profile Update</button>
                </form>
            </div>
        </div>
    `;
    
    // --- EVENT LISTENERS ---
    
    // 1. Category Form Listener
    document.getElementById('category-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
            name: document.getElementById('cat-name').value,
            dept_id: parseInt(document.getElementById('cat-dept').value),
            approval_distance: parseInt(document.getElementById('cat-distance').value)
        };
        const res = await fetch('/api/tickets/categories', { 
            method: 'POST', 
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sessionStorage.getItem('token')}` }, 
            body: JSON.stringify(payload) 
        });
        if (res.ok) {
            // Refresh global categories and re-render
            const catRes = await fetch('/api/tickets/categories', { headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` }});
            if (catRes.ok) globalCategories = await catRes.json();
            loadView('admin'); 
        } else { const err = await res.json(); alert(err.detail); }
    });

    document.getElementById('dept-form').addEventListener('submit', async (e) => { e.preventDefault(); const res = await fetch('/api/users/departments', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sessionStorage.getItem('token')}` }, body: JSON.stringify({ dept_code: document.getElementById('d-code').value, dept_name: document.getElementById('d-name').value }) }); if (res.ok) loadView('admin'); });
    
    document.getElementById('user-form').addEventListener('submit', async (e) => { 
        e.preventDefault(); 
        const payload = { 
            empid: parseInt(document.getElementById('u-empid').value), 
            name: document.getElementById('u-name').value, 
            password: document.getElementById('u-pass').value, 
            role: document.getElementById('u-role').value, 
            tier: parseInt(document.getElementById('u-tier').value), // PHASE 2 Add
            email: document.getElementById('u-email').value || null, 
            dept_id: parseInt(document.getElementById('u-dept').value) || null, 
            reporting_to_id: parseInt(document.getElementById('u-report').value) || null 
        }; 
        const res = await fetch('/api/users/', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sessionStorage.getItem('token')}` }, body: JSON.stringify(payload) }); 
        if (res.ok) { alert('Success!'); document.getElementById('user-form').reset(); } else { const err = await res.json(); alert(err.detail); } 
    });
    
    document.getElementById('reset-form').addEventListener('submit', async (e) => { e.preventDefault(); const res = await fetch(`/api/users/${document.getElementById('r-empid').value}/reset-password`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sessionStorage.getItem('token')}` }, body: JSON.stringify({ new_password: document.getElementById('r-pass').value }) }); if (res.ok) alert('Password reset.'); });
    document.getElementById('toggle-form').addEventListener('submit', async (e) => { e.preventDefault(); const res = await fetch(`/api/users/${document.getElementById('t-empid').value}/toggle-status`, { method: 'PATCH', headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` } }); if (res.ok) alert('Toggled.'); });

    document.getElementById('edit-user-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const targetId = document.getElementById('e-empid').value;
        const payload = {}; 
        if(document.getElementById('e-name').value) payload.name = document.getElementById('e-name').value;
        if(document.getElementById('e-email').value) payload.email = document.getElementById('e-email').value;
        if(document.getElementById('e-role').value) payload.role = document.getElementById('e-role').value;
        if(document.getElementById('e-tier').value) payload.tier = parseInt(document.getElementById('e-tier').value); // PHASE 2 Add
        if(document.getElementById('e-dept').value) payload.dept_id = parseInt(document.getElementById('e-dept').value);
        if(document.getElementById('e-report').value) payload.reporting_to_id = parseInt(document.getElementById('e-report').value);
        if(Object.keys(payload).length === 0) { alert("You didn't enter anything to update!"); return; }
        const res = await fetch(`/api/users/${targetId}/profile`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sessionStorage.getItem('token')}` }, body: JSON.stringify(payload) });
        if (res.ok) { alert('Personnel file successfully updated!'); document.getElementById('edit-user-form').reset(); } else { const err = await res.json(); alert(`Update Failed: ${err.detail}`); }
    });
}

/**
 * CRONUS TICKETING SYSTEM - EXECUTIVE COMMAND CENTER v2
 * Part 6: API Fetching, Timers & Lifecycle Hooks
 */

// ==========================================
// 1. LIVE BUFFER TIMER ENGINE
// ==========================================
setInterval(() => {
    const timerElements = document.querySelectorAll('.live-timer');
    const now = new Date().getTime();
    let needsRefresh = false;
    
    timerElements.forEach(el => {
        let releaseTimeStr = el.getAttribute('data-release');
        if (!releaseTimeStr.endsWith('Z')) releaseTimeStr += 'Z';
        
        const releaseTime = new Date(releaseTimeStr).getTime();
        const diff = releaseTime - now;
        
        if (diff <= 0) {
            el.innerHTML = "Processing...";
            el.classList.replace('text-amber-600', 'text-slate-500');
            needsRefresh = true; 
        } else {
            const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
            const seconds = Math.floor((diff % (1000 * 60)) / 1000);
            el.innerHTML = `0${minutes}:${seconds < 10 ? '0'+seconds : seconds}`;
        }
    });
    
    if (needsRefresh) {
        // Debounce the refresh slightly to prevent API spamming when multiple timers hit zero
        setTimeout(() => fetchAndRenderTickets(true), 1500); 
    }
}, 1000);

// ==========================================
// 2. BUFFER CONTROLS (Edit, Abort, Bypass)
// ==========================================
async function abortTicket(id) {
    if(!confirm("CRITICAL WARNING: Are you sure you want to abort and permanently delete this signal?")) return;
    const res = await fetch(`/api/tickets/${id}`, { method: 'DELETE', headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` } });
    if (res.ok) { closeModal(null, true); fetchAndRenderTickets(true); } else { const err = await res.json(); alert(err.detail || "Failed to abort."); }
}

async function saveBufferedEdits(id, currentPriority) {
    const newTitle = document.getElementById('edit-title').value;
    const newMsg = document.getElementById('edit-msg').value;
    const res = await fetch(`/api/tickets/${id}/edit-buffer`, { 
        method: 'PATCH', 
        headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}`, 'Content-Type': 'application/json' }, 
        body: JSON.stringify({ title: newTitle, message: newMsg, priority: currentPriority }) 
    });
    if (res.ok) { alert("Modifications saved successfully."); closeModal(null, true); fetchAndRenderTickets(true); } else { const err = await res.json(); alert(err.detail || "Failed to save edits."); }
}

async function bypassBuffer(id) {
    if(!confirm("Are you sure you want to bypass the safety buffer? This will immediately transmit the signal to the approval chain.")) return;
    const res = await fetch(`/api/tickets/${id}/bypass-buffer`, { 
        method: 'PATCH', 
        headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` } 
    });
    if (res.ok) { closeModal(null, true); fetchAndRenderTickets(true); } else { const err = await res.json(); alert(err.detail || "Failed to bypass."); }
}

// ==========================================
// 3. PHASE 2: ADMIN GLOBAL BROADCAST
// ==========================================
async function broadcastTicket(id) {
    if(!confirm("EXECUTIVE ACTION: Promote this ticket to a Global System Alert? It will become visible to all personnel across the company.")) return;
    const res = await fetch(`/api/tickets/${id}/broadcast`, { 
        method: 'PATCH', 
        headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` } 
    });
    if (res.ok) { 
        alert("System Alert Broadcasted Successfully.");
        closeModal(null, true); 
        fetchAndRenderTickets(); 
    } else { 
        const err = await res.json(); 
        alert(err.detail || "Failed to broadcast."); 
    }
}

// ==========================================
// 4. PHASE 2: IMPACT TRACKER (Data Analytics)
// ==========================================
async function logImpact(id) {
    if(!confirm("Are you experiencing this same issue? Clicking OK will log your data for analytics and notify the IT team.")) return;
    const res = await fetch(`/api/tickets/${id}/impact`, { 
        method: 'POST', 
        headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` } 
    });
    if (res.ok) { 
        alert("Your impact has been recorded. You will be notified when the issue is resolved.");
        closeModal(null, true); 
        fetchAndRenderTickets(true); 
    } else { 
        const err = await res.json(); 
        alert(err.detail || "Failed to log impact."); 
    }
}

// ==========================================
// 5. ADMIN CATEGORY TOGGLE (Soft Delete)
// ==========================================
async function toggleCategoryStatus(id, newStatus) {
    const action = newStatus ? "activate" : "deactivate";
    if(!confirm(`Are you sure you want to ${action} this routing category?`)) return;
    
    const res = await fetch(`/api/tickets/categories/${id}`, { 
        method: 'PATCH', 
        headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: newStatus })
    });
    
    if (res.ok) { 
        // Refresh the global category state and re-render admin panel
        const catRes = await fetch('/api/tickets/categories', { headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` }});
        if (catRes.ok) globalCategories = await catRes.json();
        loadView('admin'); 
    } else { 
        const err = await res.json(); 
        alert(err.detail || "Action failed."); 
    }
}

// ==========================================
// 6. SESSION TERMINATION
// ==========================================
function logout() { 
    sessionStorage.removeItem('token'); 
    window.location.href = '/login'; 
}