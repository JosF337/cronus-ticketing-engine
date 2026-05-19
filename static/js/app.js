/**
 * CRONUS TICKETING SYSTEM - V2.1
 * Part 1: Initialization, State Management, and Core Utilities
 */

let currentUser = null;
let globalTickets = [];
let globalDepartments = [];
let globalCategories = [];

// V2.1 State Controls
let activeTab = 'active'; 
let activeFilter = 'ALL';
let activeScope = 'my_signals';

let currentPage = 1;
const ITEMS_PER_PAGE = 60;
let activeTimers = {}; // Stores setInterval IDs to prevent memory leaks

// ==========================================
// 1. SECURITY & SESSION MANAGEMENT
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

function logout() {
    sessionStorage.removeItem('token');
    window.location.href = '/';
}

// ==========================================
// 2. UI UTILITIES & TAB NAVIGATION
// ==========================================
const escapeHTML = str => str ? str.replace(/[&<>'"]/g, tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)) : '';

function initTheme() {
    if (localStorage.theme === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        document.documentElement.classList.add('dark');
    } else {
        document.documentElement.classList.remove('dark');
    }
}

function switchTab(tabId) {
    activeTab = tabId;
    
    // UI Styling for active tab
    ['active', 'approvals', 'alerts', 'archive'].forEach(id => {
        const btn = document.getElementById(`tab-${id}`);
        if(id === tabId) {
            btn.className = "px-5 py-2.5 rounded-lg font-bold text-sm transition-all text-indigo-600 bg-white dark:bg-slate-800 shadow-sm whitespace-nowrap";
        } else {
            btn.className = "px-5 py-2.5 rounded-lg font-bold text-sm transition-all text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 whitespace-nowrap";
        }
    });

    // Update Header Text based on Tab
    const titles = {
        'active': { t: 'Active Desk', s: 'Your departmental workflow and outbound signals.' },
        'approvals': { t: 'Approval Queue', s: 'Pending authorizations requiring your endorsement.' },
        'alerts': { t: 'System Alerts', s: 'Global broadcasts and company-wide notifications.' },
        'archive': { t: 'The Archive', s: 'Resolved, aborted, and rejected historical data.' }
    };
    document.getElementById('page-title').innerText = titles[tabId].t;
    document.getElementById('page-subtitle').innerText = titles[tabId].s;

    // Contextual Filter Visibility
    document.getElementById('filter-state').style.display = (tabId === 'active' || tabId === 'approvals') ? 'block' : 'none';
    
    // Hierarchy Scope is only visible in the Archive for Managers/Admins
    if (tabId === 'archive' && currentUser && currentUser.tier > 1) {
        document.getElementById('filter-scope').style.display = 'block';
        document.getElementById('filter-scope').classList.remove('hidden');
    } else {
        document.getElementById('filter-scope').style.display = 'none';
    }

    // Reset sub-filters to default when switching tabs
    document.getElementById('filter-state').value = 'ALL';
    activeFilter = 'ALL';
    currentPage = 1;
    fetchAndRenderTickets();
}

// ==========================================
// 3. THE BUFFER TIMER ENGINE (Auto-Refresh Fix)
// ==========================================
function startBufferTimer(ticketId, releaseTimeStr, elementId) {
    if (activeTimers[ticketId]) clearInterval(activeTimers[ticketId]);

    const releaseTime = new Date(releaseTimeStr + "Z").getTime();
    const el = document.getElementById(elementId);
    let warningFired = false; // PRD Safeguard: 10-second warning
    
    activeTimers[ticketId] = setInterval(() => {
        if (!el) { clearInterval(activeTimers[ticketId]); return; }

        const now = new Date().getTime();
        const diff = releaseTime - now;

        // PRD Safeguard: 10-Second Mid-Keystroke Warning
        if (diff <= 10000 && diff > 9000 && !warningFired) {
            warningFired = true;
            // Native lightweight toast notification so it doesn't interrupt typing
            const toast = document.createElement('div');
            toast.className = 'fixed bottom-5 right-5 bg-rose-500 text-white px-6 py-3 rounded-xl font-bold shadow-2xl z-50 animate-[slideDown_0.3s_ease-out]';
            toast.innerText = '⚠️ Transmission lock engaging in 10 seconds. Finalize edits.';
            document.body.appendChild(toast);
            setTimeout(() => toast.remove(), 4000);
        }

        if (diff <= 0) {
            clearInterval(activeTimers[ticketId]);
            el.innerHTML = `<span class="text-indigo-600 dark:text-indigo-400 font-black text-[10px] uppercase tracking-widest bg-indigo-50 dark:bg-indigo-900/30 px-2 py-1 rounded-md">Processing...</span>`;
            setTimeout(() => fetchAndRenderTickets(true), 1500); 
            return;
        }

        const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const secs = Math.floor((diff % (1000 * 60)) / 1000);
        el.innerHTML = `<span class="text-rose-600 dark:text-rose-400 font-black text-xs bg-rose-50 dark:bg-rose-900/30 px-2 py-1 rounded-md animate-pulse">BUFFER: ${mins}:${secs < 10 ? '0' : ''}${secs}</span>`;
    }, 1000);
}

// ==========================================
// 4. DATA FETCHING & RENDERING (The Grid - V2.2)
// ==========================================
let searchTimeout;
window.debounceSearch = function() {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => fetchAndRenderTickets(true), 400); // Wait 400ms after user stops typing
};

async function fetchAndRenderTickets(resetPage = false) {
    if (resetPage) currentPage = 1;
    const grid = document.getElementById('ticket-grid');
    const viewport = document.getElementById('app-viewport');
    
    if (!grid) {
        viewport.innerHTML = `
            <div id="ticket-grid" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6"></div>
            <div id="pagination-controls" class="mt-10 flex justify-center gap-4"></div>
        `;
    }

    document.getElementById('ticket-grid').innerHTML = '<div class="col-span-full flex justify-center py-10"><div class="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div></div>';

    try {
        const queryParams = new URLSearchParams({
            page: currentPage,
            limit: ITEMS_PER_PAGE,
            tab: activeTab,
            filter_state: document.getElementById('filter-state')?.value || 'ALL',
            scope: document.getElementById('filter-scope')?.value || 'my_signals',
            sort_by: document.getElementById('sort-by')?.value || 'date_desc',
            search: document.getElementById('search-bar')?.value || ''
        });

        const res = await fetch(`/api/tickets/?${queryParams.toString()}`, {
            headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` }
        });

        if (!res.ok) throw new Error("Failed to fetch data");
        
        const data = await res.json();
        globalTickets = data.tickets;
        
        renderGrid(data.tickets);
        renderPagination(data.total_count);
    } catch (err) {
        document.getElementById('ticket-grid').innerHTML = `<div class="col-span-full text-center text-rose-500 font-bold py-10">Error securely fetching signals.</div>`;
    }
}

function getPriorityBadge(priorityLevel) {
    const badges = {
        1: '<span class="bg-rose-500 text-white px-2 py-0.5 rounded text-[9px] font-black tracking-widest shadow-[0_0_8px_rgba(244,63,94,0.6)] animate-pulse">P1 CRITICAL</span>',
        2: '<span class="bg-orange-500 text-white px-2 py-0.5 rounded text-[9px] font-black tracking-widest">P2 HIGH</span>',
        3: '<span class="bg-indigo-500 text-white px-2 py-0.5 rounded text-[9px] font-black tracking-widest">P3 STANDARD</span>',
        4: '<span class="bg-slate-400 text-white px-2 py-0.5 rounded text-[9px] font-black tracking-widest">P4 LOW</span>',
        5: '<span class="bg-slate-300 dark:bg-slate-700 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded text-[9px] font-black tracking-widest">P5 NON-URGENT</span>'
    };
    return badges[priorityLevel] || badges[3];
}

function getStatusColor(status) {
    // V2.2: Stronger visual weights for Draft and Open
    const colors = {
        'Draft': 'bg-amber-400 text-amber-950 font-black',
        'Open': 'bg-blue-500 text-white font-black',
        'In-Progress': 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-400',
        'Resolved': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
        'Rejected': 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400',
        'Aborted': 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
    };
    return colors[status] || 'bg-slate-100 text-slate-700';
}

function renderGrid(tickets) {
    const grid = document.getElementById('ticket-grid');
    
    // Smooth transition class added to parent
    grid.classList.add('animate-[fadeIn_0.3s_ease-out]');

    if (tickets.length === 0) {
        grid.innerHTML = `
            <div class="col-span-full flex flex-col items-center justify-center py-20 text-slate-400">
                <svg class="w-16 h-16 mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"></path></svg>
                <h3 class="text-xl font-bold text-slate-500 dark:text-slate-400">No Signals Found</h3>
                <p class="text-sm mt-1 text-slate-400 text-center max-w-sm">Try adjusting your search or filter criteria.</p>
            </div>
        `;
        return;
    }

    grid.innerHTML = tickets.map(ticket => {
        const tDept = globalDepartments.find(d => d.id === ticket.target_dept_id)?.dept_code || 'UNK';
        
        let timerBadge = '';
        if (ticket.status === 'Draft') {
            timerBadge = `<div id="timer-${ticket.id}" class="mt-3"></div>`;
            startBufferTimer(ticket.id, ticket.release_time, `timer-${ticket.id}`);
        }

        let actionButtons = '';
        if (activeTab === 'active' && ticket.status === 'Open' && (currentUser.dept_id === ticket.target_dept_id || currentUser.role === 'S.Admin')) {
            actionButtons = `<button onclick="claimTicket(event, ${ticket.id})" class="mt-4 w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-2 rounded-xl text-sm transition-colors shadow-sm">Claim Assignment</button>`;
        } else if (activeTab === 'approvals' && ticket.manager_approval === 'Pending') {
            actionButtons = `
                <div class="mt-4 flex gap-3">
                    <button onclick="endorseTicket(event, ${ticket.id}, 'approve')" class="flex-1 bg-emerald-500 hover:bg-emerald-400 text-white font-bold py-2 rounded-xl text-sm transition-colors shadow-sm">Endorse</button>
                    <button onclick="endorseTicket(event, ${ticket.id}, 'reject')" class="flex-1 bg-rose-500 hover:bg-rose-400 text-white font-bold py-2 rounded-xl text-sm transition-colors shadow-sm">Reject</button>
                </div>
            `;
        }

        const borderTopColor = ticket.is_public_alert ? 'from-amber-400 to-orange-500' : 
                               ticket.is_privatized ? 'from-rose-500 to-purple-600' : 'from-indigo-400 to-indigo-600';

        return `
            <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all relative overflow-hidden group cursor-pointer flex flex-col" onclick="openTicketModal(${ticket.id})">
                <div class="absolute top-0 left-0 w-full h-[4px] bg-gradient-to-r ${borderTopColor}"></div>
                
                <div class="flex justify-between items-start mb-3 mt-1">
                    <div class="flex items-center gap-2">
                        <span class="text-[10px] font-black tracking-widest uppercase text-slate-400">ID-${ticket.id}</span>
                        ${getPriorityBadge(ticket.priority)}
                    </div>
                    <span class="text-[10px] font-black tracking-widest uppercase px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">Target: ${tDept}</span>
                </div>
                
                <h3 class="font-bold text-lg text-slate-900 dark:text-white mb-1 line-clamp-1">${escapeHTML(ticket.title)}</h3>
                <p class="text-sm text-slate-500 dark:text-slate-400 line-clamp-2 mb-4">${escapeHTML(ticket.message)}</p>
                
                <div class="flex items-center justify-between mt-auto pt-4 border-t border-slate-100 dark:border-slate-800/80">
                    <span class="text-[11px] font-black tracking-widest uppercase px-2 py-1 rounded-md ${getStatusColor(ticket.status)}">${ticket.status}</span>
                    <span class="text-[10px] font-black tracking-widest uppercase text-slate-400">${new Date(ticket.created_at + "Z").toLocaleDateString()}</span>
                </div>
                
                ${timerBadge}
                ${actionButtons}
            </div>
        `;
    }).join('');
}

function renderPagination(totalCount) {
    const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE);
    const container = document.getElementById('pagination-controls');
    if (totalPages <= 1) { container.innerHTML = ''; return; }

    container.innerHTML = `
        <button onclick="currentPage--; fetchAndRenderTickets()" ${currentPage === 1 ? 'disabled' : ''} class="px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold disabled:opacity-50 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700">Prev</button>
        <span class="px-4 py-2 text-sm font-bold text-slate-500 flex items-center">Page ${currentPage} of ${totalPages}</span>
        <button onclick="currentPage++; fetchAndRenderTickets()" ${currentPage === totalPages ? 'disabled' : ''} class="px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold disabled:opacity-50 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700">Next</button>
    `;
}


// ==========================================
// 5. TICKET ACTIONS (Claim, Endorse, Impact)
// ==========================================
async function claimTicket(event, ticketId) {
    if (event) event.stopPropagation();
    try {
        const res = await fetch(`/api/tickets/${ticketId}/claim`, {
            method: 'PATCH',
            headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` }
        });
        if (res.ok) {
            fetchAndRenderTickets();
        } else {
            const err = await res.json();
            alert(`Claim Failed: ${err.detail}`);
        }
    } catch (e) {
        alert("Network error occurred.");
    }
}

async function endorseTicket(event, ticketId, action) {
    if (event) event.stopPropagation();
    try {
        const res = await fetch(`/api/tickets/${ticketId}/endorse`, {
            method: 'PATCH',
            headers: { 
                'Authorization': `Bearer ${sessionStorage.getItem('token')}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ action: action })
        });
        if (res.ok) {
            fetchAndRenderTickets();
        } else {
            const err = await res.json();
            alert(`Endorsement Failed: ${err.detail}`);
        }
    } catch (e) {
        alert("Network error occurred.");
    }
}

// ==========================================
// 6. COMPOSITION FORM (New Request)
// ==========================================
window.updateCategoryDropdown = function() {
    const deptId = parseInt(document.getElementById('t-dept').value);
    const catSelect = document.getElementById('t-category');
    
    if (!deptId) {
        catSelect.innerHTML = '<option value="">-- Await Department Selection --</option>';
        catSelect.disabled = true;
        return;
    }

    const filteredCats = globalCategories.filter(c => c.is_active && c.dept_id === deptId);
    
    if (filteredCats.length === 0) {
        catSelect.innerHTML = '<option value="">-- No Routing Categories Configured --</option>';
        catSelect.disabled = true;
        return;
    }

    let catOptions = '<option value="">-- Select Classification --</option>';
    filteredCats.forEach(c => {
        catOptions += `<option value="${c.id}">${escapeHTML(c.name)}</option>`;
    });

    catSelect.innerHTML = catOptions;
    catSelect.disabled = false;
};

async function renderRaiseTicket(viewport) {
    // Hide controls while composing
    document.getElementById('dashboard-controls').style.display = 'none';
    document.getElementById('page-title').innerText = "Initialize Request";
    document.getElementById('page-subtitle').innerText = "Compose a new signal for targeted routing.";

    let deptOptions = '<option value="">-- Select Target Department --</option>';
    globalDepartments.forEach(d => {
        deptOptions += `<option value="${d.id}">${escapeHTML(d.dept_code)} - ${escapeHTML(d.dept_name)}</option>`;
    });

    viewport.innerHTML = `
        <div class="max-w-3xl mx-auto bg-white dark:bg-slate-900 p-8 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm relative overflow-hidden">
            <div class="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-indigo-500 to-purple-500"></div>
            
            <button onclick="document.getElementById('dashboard-controls').style.display = 'flex'; switchTab('${activeTab}');" class="mb-6 text-sm font-bold text-slate-500 hover:text-indigo-600 flex items-center gap-2 transition-colors">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path></svg> Cancel & Return
            </button>

            <form id="ticket-form" class="space-y-6">
                
                <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div class="flex flex-col gap-1.5">
                        <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">1. Target Department</label>
                        <select id="t-dept" onchange="updateCategoryDropdown()" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer">
                            ${deptOptions}
                        </select>
                    </div>
                    <div class="flex flex-col gap-1.5">
                        <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">2. Routing Category</label>
                        <select id="t-category" required disabled class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer disabled:opacity-50">
                            <option value="">-- Await Department Selection --</option>
                        </select>
                    </div>
                </div>
                
                <div class="flex flex-col gap-1.5">
                    <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Subject</label>
                    <input type="text" id="t-title" placeholder="Brief subject line" required class="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500">
                </div>
                
                <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div class="flex flex-col gap-1.5">
                        <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Priority</label>
                        <select id="t-priority" required class="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer">
                            <option value="1">1 - Critical System Down</option>
                            <option value="2">2 - High Impact</option>
                            <option value="3" selected>3 - Standard Request</option>
                            <option value="4">4 - Low / Minor</option>
                            <option value="5">5 - Non-Urgent</option>
                        </select>
                    </div>
                    
                    <div class="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer" onclick="document.getElementById('t-privatize').click()">
                        <input type="checkbox" id="t-privatize" onclick="event.stopPropagation()" class="w-5 h-5 text-indigo-600 rounded cursor-pointer">
                        <div>
                            <label class="text-xs font-black text-slate-900 dark:text-white uppercase tracking-widest cursor-pointer">Ghost Protocol</label>
                            <p class="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Hide from standard technicians.</p>
                        </div>
                    </div>
                </div>

                <div class="flex flex-col gap-1.5">
                    <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Details</label>
                    <textarea id="t-msg" rows="5" placeholder="Max 250 words..." required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-medium outline-none resize-none focus:ring-2 focus:ring-indigo-500"></textarea>
                </div>
                
                <button type="submit" class="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-4 rounded-xl font-black text-sm tracking-widest uppercase transition-all shadow-md">
                    Initialize Transmission
                </button>
            </form>
        </div>
    `;
    
    document.getElementById('ticket-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const formData = new FormData();
        formData.append('category_id', document.getElementById('t-category').value);
        formData.append('title', document.getElementById('t-title').value);
        formData.append('message', document.getElementById('t-msg').value);
        formData.append('priority', document.getElementById('t-priority').value);
        formData.append('is_privatized', document.getElementById('t-privatize').checked ? 'true' : 'false');
        
        const res = await fetch('/api/tickets/', { 
            method: 'POST', 
            headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` }, 
            body: formData 
        });
        
        if (res.ok) {
            alert("Signal Transmitted. 3-Minute Buffer Lock engaged.");
            document.getElementById('dashboard-controls').style.display = 'flex';
            switchTab('active'); 
        } else { 
            const err = await res.json(); 
            alert(`Transmission Failed: ${err.detail}`); 
        }
    });
}

// ==========================================
// 7. SYSTEM INITIALIZATION (Startup Sequence)
// ==========================================
window.onload = async () => {
    const token = sessionStorage.getItem('token');
    if (!token) { window.location.href = '/'; return; }

    initTheme();

    try {
        // Parallel Data Fetching for Speed
        const [meRes, deptRes, catRes] = await Promise.all([
            fetch('/api/users/me', { headers: { 'Authorization': `Bearer ${token}` } }),
            fetch('/api/users/departments', { headers: { 'Authorization': `Bearer ${token}` } }),
            fetch('/api/tickets/categories', { headers: { 'Authorization': `Bearer ${token}` } })
        ]);

        if (!meRes.ok) throw new Error("Auth failed");
        
        currentUser = await meRes.json();
        globalDepartments = await deptRes.json();
        if(catRes.ok) globalCategories = await catRes.json();

        // Update User Badges
        document.getElementById('user-badge-name').innerText = currentUser.name;
        document.getElementById('user-badge-role').innerText = `Tier ${currentUser.tier} | ${currentUser.role}`;

        // Unlock S.Admin tools if applicable
        if (currentUser.role === 'Admin' || currentUser.role === 'S.Admin') {
            document.getElementById('btn-admin-matrix').classList.remove('hidden');
        }

        // Initialize the UI Grid
        switchTab('active');
        
    } catch (e) {
        logout();
    }
};

// ==========================================
// 8. TICKET PREVIEW ENGINE & PRD SAFEGUARDS
// ==========================================
window.openTicketModal = function(ticketId) {
    const ticket = globalTickets.find(t => t.id === ticketId);
    if (!ticket) return;

    const tDept = globalDepartments.find(d => d.id === ticket.target_dept_id)?.dept_code || 'UNK';
    
    // PRD SAFEGUARD: HR Compliance Loophole Masking
    // If it's an HR ticket, and you are an S.Admin looking via Universal View, and you didn't create it... mask it.
    let displayMessage = ticket.message;
    if (tDept === 'HR' && currentUser.role === 'S.Admin' && ticket.creator_id !== currentUser.id) {
        displayMessage = "🔒 [ENCRYPTED: HR COMPLIANCE PROTOCOL]\n\nPayload masked to preserve employee confidentiality. S.Admin metadata access only.";
    }
    
    // Dynamically build Action Buttons
    let actionButtons = '';
    if (ticket.status === 'Draft' && ticket.creator_id === currentUser.id) {
        actionButtons = `<button onclick="updateTicketStatus(${ticket.id}, 'Aborted'); closeModal();" class="w-full bg-rose-500 hover:bg-rose-400 text-white font-bold py-3 rounded-xl transition-colors mt-4 shadow-lg shadow-rose-500/30">Abort Transmission</button>`;
    } else if (activeTab === 'active' && ticket.status === 'Open' && (currentUser.dept_id === ticket.target_dept_id || currentUser.role === 'S.Admin')) {
        actionButtons = `<button onclick="claimTicket(event, ${ticket.id}); closeModal();" class="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-3 rounded-xl transition-colors mt-4 shadow-lg shadow-indigo-500/30">Claim Assignment</button>`;
    } else if (activeTab === 'active' && ticket.status === 'In-Progress' && ticket.handler_id === currentUser.id) {
        // PRD SAFEGUARD: Concurrency Soft-Lock
        if (ticket.manager_approval === 'Pending') {
            actionButtons = `<div class="mt-4 p-4 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700/50 rounded-xl text-center text-amber-700 dark:text-amber-400 text-sm font-bold">🔒 Resolution locked. Awaiting managerial endorsement.</div>`;
        } else {
            actionButtons = `<button onclick="updateTicketStatus(${ticket.id}, 'Resolved', 'Fulfillment Completed'); closeModal();" class="w-full bg-emerald-500 hover:bg-emerald-400 text-white font-bold py-3 rounded-xl transition-colors mt-4 shadow-lg shadow-emerald-500/30">Mark as Resolved</button>`;
        }
    } else if (activeTab === 'approvals' && ticket.manager_approval === 'Pending') {
        actionButtons = `
            <div class="flex gap-4 mt-4">
                <button onclick="endorseTicket(event, ${ticket.id}, 'approve'); closeModal();" class="flex-1 bg-emerald-500 hover:bg-emerald-400 text-white font-bold py-3 rounded-xl transition-colors shadow-lg shadow-emerald-500/30">Endorse Request</button>
                <button onclick="endorseTicket(event, ${ticket.id}, 'reject'); closeModal();" class="flex-1 bg-rose-500 hover:bg-rose-400 text-white font-bold py-3 rounded-xl transition-colors shadow-lg shadow-rose-500/30">Reject</button>
            </div>
        `;
    }

    closeModal();
    const modalDiv = document.createElement('div');
    modalDiv.id = 'ticket-modal';
    modalDiv.className = 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm transition-opacity';
    modalDiv.onclick = (e) => { if(e.target === modalDiv) closeModal(); };

    modalDiv.innerHTML = `
        <div class="bg-white dark:bg-slate-900 w-full max-w-2xl rounded-[2rem] shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden relative flex flex-col max-h-[90vh] animate-[fadeIn_0.2s_ease-out]">
            <div class="px-8 py-6 border-b border-slate-100 dark:border-slate-800 flex justify-between items-start bg-slate-50 dark:bg-slate-800/50">
                <div>
                    <div class="flex flex-wrap items-center gap-2 mb-2">
                        <span class="text-xs font-black tracking-widest uppercase text-slate-400">ID-${ticket.id}</span>
                        <span class="text-[10px] font-black tracking-widest uppercase px-2 py-1 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-400">Target: ${tDept}</span>
                        <span class="text-[10px] font-black tracking-widest uppercase px-2 py-1 rounded ${getStatusColor(ticket.status)}">${ticket.status}</span>
                    </div>
                    <h2 class="text-2xl font-black text-slate-900 dark:text-white leading-tight pr-4">${escapeHTML(ticket.title)}</h2>
                </div>
                <button onclick="closeModal()" class="text-slate-400 hover:text-rose-500 transition-colors p-2 bg-white dark:bg-slate-800 rounded-full shadow-sm border border-slate-200 dark:border-slate-700 shrink-0">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M6 18L18 6M6 6l12 12"></path></svg>
                </button>
            </div>
            
            <div class="px-8 py-6 overflow-y-auto">
                <div class="mb-8">
                    <h4 class="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Original Transmission</h4>
                    <p class="text-slate-700 dark:text-slate-300 whitespace-pre-wrap font-medium leading-relaxed bg-slate-50 dark:bg-slate-800/50 p-6 rounded-2xl border border-slate-100 dark:border-slate-700/50">${escapeHTML(displayMessage)}</p>
                </div>
                ${ticket.status === 'Draft' ? `<div id="modal-timer-${ticket.id}" class="mb-6 flex justify-center"></div>` : ''}
                ${actionButtons}
            </div>
        </div>
    `;

    document.body.appendChild(modalDiv);
    if (ticket.status === 'Draft') {
        startBufferTimer(ticket.id, ticket.release_time, `modal-timer-${ticket.id}`);
    }
}

// ==========================================
// 9. ACTION & COMMUNICATION UTILITIES
// ==========================================

window.updateTicketStatus = async function(ticketId, status, subStatus = null) {
    if (!confirm(`Are you sure you want to change the status to ${status}?`)) return;

    try {
        const payload = { status: status };
        if (subStatus) payload.sub_status = subStatus;

        const res = await fetch(`/api/tickets/${ticketId}/status`, {
            method: 'PATCH',
            headers: {
                'Authorization': `Bearer ${sessionStorage.getItem('token')}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        if (res.ok) {
            closeModal();
            fetchAndRenderTickets();
        } else {
            const err = await res.json();
            alert(`Status Update Failed: ${err.detail}`);
        }
    } catch (e) {
        alert("Network error occurred.");
    }
};

window.reportImpact = async function(event, ticketId) {
    if (event) event.stopPropagation();
    if (!confirm("Are you affected by this system alert? This will log an impact ticket for you.")) return;

    try {
        const res = await fetch(`/api/tickets/${ticketId}/impact`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` }
        });

        if (res.ok) {
            alert("Impact successfully logged. You will be notified when the issue is resolved.");
            fetchAndRenderTickets(); 
        } else {
            const err = await res.json();
            alert(`Impact Report Failed: ${err.detail}`);
        }
    } catch (e) {
        alert("Network error occurred.");
    }
};

window.postComment = async function(event, ticketId) {
    if (event) event.preventDefault();
    const msgInput = document.getElementById(`comment-msg-${ticketId}`);
    if (!msgInput || !msgInput.value.trim()) return;

    try {
        const res = await fetch(`/api/tickets/${ticketId}/comments`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${sessionStorage.getItem('token')}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ message: msgInput.value.trim() })
        });

        if (res.ok) {
            // Re-open the modal seamlessly to show the new comment
            openTicketModal(ticketId);
        } else {
            const err = await res.json();
            alert(`Failed to post comment: ${err.detail}`);
        }
    } catch (e) {
        alert("Network error occurred.");
    }
};

window.toggleStar = async function(event, ticketId, currentStatus) {
    if (event) event.stopPropagation();
    try {
        const res = await fetch(`/api/tickets/${ticketId}/status`, {
            method: 'PATCH',
            headers: {
                'Authorization': `Bearer ${sessionStorage.getItem('token')}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ is_starred: !currentStatus })
        });

        if (res.ok) {
            fetchAndRenderTickets(); 
        }
    } catch (e) {
        console.error("Failed to toggle priority star", e);
    }
};

// ==========================================
// 10. SYSTEM CONTROL MATRIX & SPA ROUTING
// ==========================================

// SPA Routing: Fixes the "Browser Back Button" logout issue
window.loadView = function(view, pushToHistory = true) {
    const viewport = document.getElementById('app-viewport');
    
    if (pushToHistory) {
        history.pushState({ view: view }, "", `/dashboard`);
    }

    if (view === 'admin') {
        renderAdminMatrix(viewport);
    } else if (view === 'home' || view === 'active') {
        document.getElementById('dashboard-controls').style.display = 'flex';
        document.getElementById('page-title').innerText = "Active Desk";
        document.getElementById('page-subtitle').innerText = "Your departmental workflow and outbound signals.";
        switchTab(activeTab); // Restores grid
    } else if (view === 'raise') {
        renderRaiseTicket(viewport);
    }
};

// Listen for browser Back/Forward arrows
window.onpopstate = function(event) {
    if (event.state && event.state.view) {
        loadView(event.state.view, false);
    } else {
        loadView('home', false);
    }
};

window.renderAdminMatrix = async function(viewport) {
    document.getElementById('dashboard-controls').style.display = 'none';
    document.getElementById('page-title').innerText = "System Control Matrix";
    document.getElementById('page-subtitle').innerText = "Global architecture, routing rules, and personnel roster.";
    viewport.innerHTML = '<div class="flex justify-center py-10"><div class="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div></div>';

    // Fetch the full roster
    let allUsers = [];
    try {
        const res = await fetch('/api/users/all', { headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` } });
        if(res.ok) allUsers = await res.json();
    } catch(e) { console.error(e); }

    let deptOptions = '<option value="">-- Select Dept --</option>';
    globalDepartments.forEach(d => deptOptions += `<option value="${d.id}">${escapeHTML(d.dept_code)} - ${escapeHTML(d.dept_name)}</option>`);

    let catList = globalCategories.map(c => `
        <div class="flex justify-between items-center p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-100 dark:border-slate-700 mt-2">
            <div>
                <p class="text-sm font-bold text-slate-800 dark:text-slate-200">${escapeHTML(c.name)}</p>
                <p class="text-[10px] uppercase text-slate-500 font-bold tracking-widest mt-0.5">Dist: ${c.approval_distance} | ${c.is_active ? '<span class="text-emerald-500">Active</span>' : '<span class="text-rose-500">Disabled</span>'}</p>
            </div>
            <button onclick="toggleCategoryStatus(${c.id}, ${!c.is_active})" class="text-xs font-bold px-3 py-1.5 rounded-md transition-colors ${c.is_active ? 'bg-rose-100 text-rose-700 hover:bg-rose-200 dark:bg-rose-900/30 dark:text-rose-400' : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400'}">${c.is_active ? 'Disable' : 'Enable'}</button>
        </div>
    `).join('');

    let rosterList = allUsers.map(u => {
        const uDept = globalDepartments.find(d => d.id === u.dept_id)?.dept_code || 'UNK';
        const isActive = u.status === 'Active';
        return `
        <tr class="border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
            <td class="py-3 px-4 text-sm font-bold text-slate-900 dark:text-white">${u.empid}</td>
            <td class="py-3 px-4 text-sm font-medium text-slate-700 dark:text-slate-300">${escapeHTML(u.name)}</td>
            <td class="py-3 px-4 text-xs font-black tracking-widest uppercase text-slate-500">${uDept} | T${u.tier} | ${u.role}</td>
            <td class="py-3 px-4 text-right flex justify-end gap-2">
                <button onclick="triggerEditUser(${u.empid})" class="px-3 py-1 bg-indigo-100 text-indigo-700 hover:bg-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-400 dark:hover:bg-indigo-900/50 rounded text-xs font-bold transition-colors">Edit</button>
                <button onclick="toggleUserStatus(${u.empid}, '${isActive ? 'Disabled' : 'Active'}')" class="px-3 py-1 ${isActive ? 'bg-rose-100 text-rose-700 hover:bg-rose-200 dark:bg-rose-900/30 dark:text-rose-400' : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400'} rounded text-xs font-bold transition-colors">${isActive ? 'Lock' : 'Unlock'}</button>
            </td>
        </tr>`;
    }).join('');

    viewport.innerHTML = `
        <div class="mb-6">
            <button onclick="loadView('home')" class="text-sm font-bold text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-2 transition-colors">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path></svg> Return to Dashboard
            </button>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
            <div class="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col">
                <h3 class="text-lg font-black text-slate-900 dark:text-white mb-4">Departments</h3>
                <form id="form-dept" class="space-y-4">
                    <input type="text" id="d-code" placeholder="Code (e.g., IT)" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500">
                    <input type="text" id="d-name" placeholder="Full Name" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500">
                    <button type="submit" class="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-3 rounded-xl font-bold text-sm transition-colors">Initialize Department</button>
                </form>
            </div>

            <div class="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col">
                <h3 class="text-lg font-black text-slate-900 dark:text-white mb-4">Routing Rules</h3>
                <form id="form-cat" class="space-y-4 mb-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                    <input type="text" id="c-name" placeholder="Category Name" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none">
                    <select id="c-dept" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none">${deptOptions}</select>
                    <select id="c-dist" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none">
                        <option value="0">Distance: 0</option><option value="1">Distance: 1</option><option value="2">Distance: 2</option><option value="3">Distance: 3</option>
                    </select>
                    <button type="submit" class="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-3 rounded-xl font-bold text-sm transition-colors">Add Category</button>
                </form>
                <div class="overflow-y-auto pr-2 custom-scrollbar flex-1 max-h-48">${catList || '<p class="text-sm font-bold text-slate-500">No categories found.</p>'}</div>
            </div>

            <div class="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col">
                <h3 class="text-lg font-black text-slate-900 dark:text-white mb-4">Provision Personnel</h3>
                <form id="form-user" class="space-y-4">
                    <div class="grid grid-cols-2 gap-4">
                        <input type="number" id="u-empid" placeholder="Emp ID" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none">
                        <input type="text" id="u-name" placeholder="Full Name" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none">
                    </div>
                    <input type="email" id="u-email" placeholder="Email Address" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none">
                    <input type="password" id="u-pass" placeholder="Initial Password" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none">
                    <div class="grid grid-cols-2 gap-4">
                        <select id="u-role" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none">
                            <option value="Standard">Standard</option><option value="Leader">Leader</option><option value="Admin">Admin</option>
                        </select>
                        <select id="u-tier" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none">
                            <option value="1">Tier 1</option><option value="2">Tier 2</option><option value="3">Tier 3</option><option value="4">Tier 4</option>
                        </select>
                    </div>
                    <select id="u-dept" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none">${deptOptions}</select>
                    <input type="number" id="u-manager" placeholder="Reports To (Manager Emp ID - Optional)" class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none">
                    <button type="submit" class="w-full bg-slate-900 dark:bg-indigo-600 text-white py-3 rounded-xl font-black text-sm transition-all hover:bg-black">Onboard User</button>
                </form>
            </div>
        </div>

        <div class="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <h3 class="text-lg font-black text-slate-900 dark:text-white mb-4">Personnel Active Roster</h3>
            <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse">
                    <thead>
                        <tr class="bg-slate-50 dark:bg-slate-800 text-[10px] uppercase font-black tracking-widest text-slate-400">
                            <th class="py-3 px-4 rounded-tl-lg">EMP ID</th>
                            <th class="py-3 px-4">Name</th>
                            <th class="py-3 px-4">Classification</th>
                            <th class="py-3 px-4 text-right rounded-tr-lg">Actions</th>
                        </tr>
                    </thead>
                    <tbody>${rosterList}</tbody>
                </table>
            </div>
        </div>
    `;

    // Reattach Event Listeners
    document.getElementById('form-dept').addEventListener('submit', async (e) => {
        e.preventDefault();
        await submitAdminForm('/api/users/departments', { dept_code: document.getElementById('d-code').value, dept_name: document.getElementById('d-name').value }, "Department Initialized.");
    });
    document.getElementById('form-cat').addEventListener('submit', async (e) => {
        e.preventDefault();
        await submitAdminForm('/api/tickets/categories', { name: document.getElementById('c-name').value, dept_id: parseInt(document.getElementById('c-dept').value), approval_distance: parseInt(document.getElementById('c-dist').value), is_active: true }, "Routing Rule Configured.");
    });
    document.getElementById('form-user').addEventListener('submit', async (e) => {
        e.preventDefault();
        const mgrVal = document.getElementById('u-manager').value;
        await submitAdminForm('/api/users/', {
            empid: parseInt(document.getElementById('u-empid').value), name: document.getElementById('u-name').value, email: document.getElementById('u-email').value,
            password: document.getElementById('u-pass').value, role: document.getElementById('u-role').value, tier: parseInt(document.getElementById('u-tier').value),
            dept_id: parseInt(document.getElementById('u-dept').value), reporting_to_id: mgrVal ? parseInt(mgrVal) : null
        }, "Personnel Successfully Provisioned.");
    });
};

async function submitAdminForm(endpoint, payload, successMsg) {
    try {
        const res = await fetch(endpoint, { method: 'POST', headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        if (res.ok) {
            alert(successMsg);
            const [deptRes, catRes] = await Promise.all([ fetch('/api/users/departments', { headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` } }), fetch('/api/tickets/categories', { headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` } }) ]);
            globalDepartments = await deptRes.json();
            globalCategories = await catRes.json();
            renderAdminMatrix(document.getElementById('app-viewport')); 
        } else {
            const err = await res.json();
            alert(`Action Failed: ${err.detail}`);
        }
    } catch (e) { alert("Network error occurred."); }
}

window.toggleCategoryStatus = async function(id, newStatus) {
    if(!confirm(`Are you sure you want to ${newStatus ? 'enable' : 'disable'} this rule?`)) return;
    try {
        const res = await fetch(`/api/tickets/categories/${id}`, { method: 'PATCH', headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ is_active: newStatus }) });
        if (res.ok) { 
            const catRes = await fetch('/api/tickets/categories', { headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` }});
            globalCategories = await catRes.json();
            renderAdminMatrix(document.getElementById('app-viewport')); 
        }
    } catch (e) { alert("Network error."); }
};

window.toggleUserStatus = async function(empid, newStatus) {
    if(!confirm(`Are you sure you want to mark this user as ${newStatus}?`)) return;
    try {
        const res = await fetch(`/api/users/${empid}/profile`, { method: 'PUT', headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: newStatus }) });
        if (res.ok) renderAdminMatrix(document.getElementById('app-viewport'));
    } catch (e) { alert("Network error."); }
};

// ==========================================
// MODAL UTILITY (Restored)
// ==========================================
window.closeModal = function() {
    const existing = document.getElementById('ticket-modal');
    if(existing) existing.remove();
};

window.triggerEditUser = async function(empid) {
    let userToEdit = null;
    let allUsers = [];
    
    try {
        const res = await fetch('/api/users/all', { headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}` } });
        if(res.ok) {
            allUsers = await res.json();
            userToEdit = allUsers.find(u => u.empid === empid);
        }
    } catch(e) { console.error(e); }

    if (!userToEdit) { alert("Error fetching user data."); return; }

    // Look up the Manager's EmpID for pre-filling (since DB stores the raw ID)
    let currentManagerEmpId = '';
    if (userToEdit.reporting_to_id) {
        const manager = allUsers.find(u => u.id === userToEdit.reporting_to_id);
        if (manager) currentManagerEmpId = manager.empid;
    }

    // Build Department Options dynamically and select the current one
    let deptOptionsEdit = '<option value="">-- Select Dept --</option>';
    globalDepartments.forEach(d => {
        const isSelected = d.id === userToEdit.dept_id ? 'selected' : '';
        deptOptionsEdit += `<option value="${d.id}" ${isSelected}>${escapeHTML(d.dept_code)} - ${escapeHTML(d.dept_name)}</option>`;
    });

    // Create the Expanded Edit Modal
    window.closeModal(); 
    const modalDiv = document.createElement('div');
    modalDiv.id = 'ticket-modal'; 
    modalDiv.className = 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm transition-opacity';
    modalDiv.onclick = (e) => { if(e.target === modalDiv) window.closeModal(); };

    modalDiv.innerHTML = `
        <div class="bg-white dark:bg-slate-900 w-full max-w-lg rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden relative flex flex-col animate-[fadeIn_0.2s_ease-out]">
            <div class="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-slate-50 dark:bg-slate-800/50">
                <h2 class="text-lg font-black text-slate-900 dark:text-white">Modify Personnel: ${userToEdit.empid}</h2>
                <button onclick="window.closeModal()" class="text-slate-400 hover:text-rose-500 transition-colors p-2 bg-white dark:bg-slate-800 rounded-full shadow-sm border border-slate-200 dark:border-slate-700">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M6 18L18 6M6 6l12 12"></path></svg>
                </button>
            </div>
            
            <form id="form-edit-user" class="p-6 space-y-4">
                
                <div class="grid grid-cols-2 gap-4">
                    <div class="flex flex-col gap-1">
                        <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Full Name</label>
                        <input type="text" id="edit-name" value="${escapeHTML(userToEdit.name)}" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500">
                    </div>
                    <div class="flex flex-col gap-1">
                        <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Email Address</label>
                        <input type="email" id="edit-email" value="${escapeHTML(userToEdit.email)}" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500">
                    </div>
                </div>

                <div class="grid grid-cols-2 gap-4">
                    <div class="flex flex-col gap-1">
                        <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">System Role</label>
                        <select id="edit-role" class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none cursor-pointer">
                            <option value="Standard" ${userToEdit.role === 'Standard' ? 'selected' : ''}>Standard</option>
                            <option value="Leader" ${userToEdit.role === 'Leader' ? 'selected' : ''}>Leader</option>
                            <option value="Admin" ${userToEdit.role === 'Admin' ? 'selected' : ''}>Admin</option>
                            <option value="S.Admin" ${userToEdit.role === 'S.Admin' ? 'selected' : ''}>S.Admin</option>
                        </select>
                    </div>
                    <div class="flex flex-col gap-1">
                        <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Classification Tier</label>
                        <select id="edit-tier" class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none cursor-pointer">
                            <option value="1" ${userToEdit.tier === 1 ? 'selected' : ''}>Tier 1</option>
                            <option value="2" ${userToEdit.tier === 2 ? 'selected' : ''}>Tier 2</option>
                            <option value="3" ${userToEdit.tier === 3 ? 'selected' : ''}>Tier 3</option>
                            <option value="4" ${userToEdit.tier === 4 ? 'selected' : ''}>Tier 4</option>
                        </select>
                    </div>
                </div>

                <div class="grid grid-cols-2 gap-4">
                    <div class="flex flex-col gap-1">
                        <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Department</label>
                        <select id="edit-dept" required class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none cursor-pointer">
                            ${deptOptionsEdit}
                        </select>
                    </div>
                    <div class="flex flex-col gap-1">
                        <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Manager (Emp ID)</label>
                        <input type="number" id="edit-manager" value="${currentManagerEmpId}" placeholder="Leave blank if none" class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500">
                    </div>
                </div>

                <div class="flex flex-col gap-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Security</label>
                    <input type="password" id="edit-pass" placeholder="Type new password to override, or leave blank" class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500">
                </div>
                
                <button type="submit" class="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-3 rounded-xl font-black text-sm transition-all mt-4 shadow-md">Commit Modifications</button>
            </form>
        </div>
    `;

    document.body.appendChild(modalDiv);

    document.getElementById('form-edit-user').addEventListener('submit', async (e) => {
        e.preventDefault();
        
        // Harvest all expanded inputs
        const mgrVal = document.getElementById('edit-manager').value;
        const newPass = document.getElementById('edit-pass').value;
        
        let payload = {
            name: document.getElementById('edit-name').value,
            email: document.getElementById('edit-email').value,
            role: document.getElementById('edit-role').value,
            tier: parseInt(document.getElementById('edit-tier').value),
            dept_id: parseInt(document.getElementById('edit-dept').value),
            reporting_to_id: mgrVal ? parseInt(mgrVal) : null // Backend translation layer handles this perfectly
        };
        
        if (newPass) payload.password = newPass;

        try {
            const res = await fetch(`/api/users/${empid}/profile`, { 
                method: 'PUT', 
                headers: { 'Authorization': `Bearer ${sessionStorage.getItem('token')}`, 'Content-Type': 'application/json' }, 
                body: JSON.stringify(payload) 
            });
            if(res.ok) {
                window.closeModal();
                renderAdminMatrix(document.getElementById('app-viewport'));
            } else {
                const err = await res.json();
                alert(`Update Failed: ${err.detail}`);
            }
        } catch (err) { alert("Network error."); }
    });
};

// ==========================================
// 11. DYNAMIC ISLAND & FINAL POLISH
// ==========================================

window.renderDynamicIsland = function() {
    // Remove any existing badge to prevent duplicates
    const existing = document.getElementById('user-identity-badge');
    if (existing) existing.remove();

    const badge = document.createElement('div');
    badge.id = 'user-identity-badge';
    // Sleek, floating, frosted-glass styling
    badge.className = 'fixed top-6 left-1/2 -translate-x-1/2 bg-slate-900/95 dark:bg-black/95 backdrop-blur-xl border border-slate-700/50 dark:border-slate-800 text-white px-6 py-2.5 rounded-full shadow-2xl flex items-center gap-4 z-50 animate-[slideDown_0.4s_ease-out]';
    
    badge.innerHTML = `
        <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.6)]"></span>
            <span class="text-[10px] font-black tracking-widest uppercase text-slate-200">EMP-${currentUser.empid || currentUser.id}</span>
        </div>
        <div class="w-px h-4 bg-slate-700"></div>
        <span class="text-[11px] font-black tracking-widest uppercase text-indigo-400">Tier ${currentUser.tier} | ${currentUser.role}</span>
    `;
    
    document.body.appendChild(badge);
    
    // Inject the smooth transition keyframes if they don't exist
    if (!document.getElementById('dynamic-island-styles')) {
        const style = document.createElement('style');
        style.id = 'dynamic-island-styles';
        style.textContent = `
            @keyframes slideDown {
                from { transform: translate(-50%, -150%); opacity: 0; }
                to { transform: translate(-50%, 0); opacity: 1; }
            }
            @keyframes fadeIn {
                from { opacity: 0; transform: scale(0.95); }
                to { opacity: 1; transform: scale(1); }
            }
        `;
        document.head.appendChild(style);
    }
};

// Hook into the existing initialization sequence to trigger the Island
const originalOnload = window.onload;
window.onload = async (e) => {
    // Run the massive data-fetching sequence we built in Segment 3
    if (originalOnload) await originalOnload(e);
    
    // Once the user data is loaded, pop the Dynamic Island down
    if (currentUser) {
        renderDynamicIsland();
    }
};