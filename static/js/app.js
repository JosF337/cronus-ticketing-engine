let currentUser = null;
let globalTickets = [];
let activeFilter = 'ALL'; // New filter state
let globalDepartments = []; // NEW: Store departments globally

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', async () => {
    const token = localStorage.getItem('token');
    if (!token) { window.location.href = '/login'; return; }
    
    try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        currentUser = { empid: parseInt(payload.sub), role: payload.role };
        
        if (currentUser.role === 'S.Admin') {
            document.getElementById('nav-admin').classList.remove('hidden');
        }

        // USER IDENTITY BADGE
        const existingBadge = document.getElementById('user-identity-badge');
        if (!existingBadge) {
            const badge = document.createElement('div');
            badge.id = 'user-identity-badge';
            badge.className = "fixed top-6 left-1/2 -translate-x-1/2 bg-slate-900 text-white px-5 py-2.5 rounded-full text-xs font-black tracking-widest shadow-xl z-[100] border-2 border-slate-700 flex items-center gap-3 backdrop-blur-md bg-opacity-90";
            badge.innerHTML = `<span class="relative flex h-2.5 w-2.5"><span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span><span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span></span> PORTAL: EMPID #${currentUser.empid} <span class="text-slate-500">|</span> ${currentUser.role.toUpperCase()}`;
            document.body.appendChild(badge);
        }

        // NEW: Fetch all departments so we can translate IDs to Names globally
        const deptRes = await fetch('/api/users/departments');
        if (deptRes.ok) globalDepartments = await deptRes.json();

    } catch (e) { logout(); }
    
    loadView('home');
});

// --- ROUTER ---
async function loadView(view) {
    const viewport = document.getElementById('app-viewport');
    viewport.innerHTML = '<div class="flex justify-center mt-20"><div class="animate-spin rounded-full h-12 w-12 border-b-4 border-slate-900"></div></div>';
    
    if (view === 'home') await renderHome(viewport);
    else if (view === 'raise') await renderRaiseTicket(viewport);
    else if (view === 'admin') await renderAdmin(viewport);
}

// --- VIEW 1: HOME (EXECUTIVE DASHBOARD) ---
async function renderHome(viewport) {
    try {
        const response = await fetch('/api/tickets/', {
            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
        });
        globalTickets = await response.json();

        // Sort: Starred first, then newest
        globalTickets.sort((a, b) => {
            if (a.is_starred === b.is_starred) return new Date(b.created_at) - new Date(a.created_at);
            return a.is_starred ? -1 : 1;
        });

        const html = `
            <div class="flex flex-col md:flex-row md:items-end justify-between mb-4 gap-4">
                <h2 class="text-3xl font-black text-slate-900 tracking-tight">Active Pulse</h2>
                
                <div class="relative w-full md:w-96">
                    <svg class="absolute left-4 top-3.5 w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                    <input type="text" id="ticket-search" onkeyup="applyFilters()" placeholder="Search ID, Subject, or Name..." class="w-full bg-white border border-slate-200 rounded-full pl-12 pr-5 py-3 font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm transition-shadow">
                </div>
            </div>

            <div class="flex gap-2 mb-8 overflow-x-auto pb-2 scrollbar-hide">
                <button onclick="setFilter('ALL')" class="${activeFilter === 'ALL' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200'} px-5 py-2 rounded-full text-xs font-black tracking-widest uppercase shadow-sm hover:scale-105 transition-all">All Signals</button>
                <button onclick="setFilter('OUTBOUND')" class="${activeFilter === 'OUTBOUND' ? 'bg-purple-600 text-white' : 'bg-white text-slate-600 border border-slate-200'} px-5 py-2 rounded-full text-xs font-black tracking-widest uppercase shadow-sm hover:scale-105 transition-all">Raised By Me</button>
                <button onclick="setFilter('OPEN')" class="${activeFilter === 'OPEN' ? 'bg-rose-500 text-white' : 'bg-white text-slate-600 border border-slate-200'} px-5 py-2 rounded-full text-xs font-black tracking-widest uppercase shadow-sm hover:scale-105 transition-all">Open (Unclaimed)</button>
                <button onclick="setFilter('IN_PROGRESS')" class="${activeFilter === 'IN_PROGRESS' ? 'bg-amber-500 text-white' : 'bg-white text-slate-600 border border-slate-200'} px-5 py-2 rounded-full text-xs font-black tracking-widest uppercase shadow-sm hover:scale-105 transition-all">In Progress</button>
                <button onclick="setFilter('MY_CLAIMS')" class="${activeFilter === 'MY_CLAIMS' ? 'bg-indigo-500 text-white' : 'bg-white text-slate-600 border border-slate-200'} px-5 py-2 rounded-full text-xs font-black tracking-widest uppercase shadow-sm hover:scale-105 transition-all">My Tasks</button>
                </div>

            <div id="ticket-grid" class="grid gap-6 md:grid-cols-2 lg:grid-cols-3"></div>
        `;
        viewport.innerHTML = html;
        applyFilters();

    } catch (err) {
        viewport.innerHTML = `<div class="p-4 bg-rose-50 text-rose-600 font-bold rounded-xl text-center">Failed to load signals.</div>`;
    }
}

// --- DYNAMIC FILTERING ENGINE ---
function setFilter(type) {
    activeFilter = type;
    loadView('home'); // Reloads to apply button styling and filter
}

function applyFilters() {
    const query = document.getElementById('ticket-search').value.toLowerCase();
    
    const filtered = globalTickets.filter(t => {
        // 1. Text Search
        const matchesText = t.title.toLowerCase().includes(query) || 
                            t.id.toString().includes(query) || 
                            (t.creator && t.creator.name.toLowerCase().includes(query)) ||
                            (t.handler && t.handler.name.toLowerCase().includes(query));
        
        // 2. Button State Filter
        let matchesState = true;
        if (activeFilter === 'OUTBOUND') matchesState = (t.creator && t.creator.empid === currentUser.empid);
        if (activeFilter === 'OPEN') matchesState = (t.status === 'Open');
        if (activeFilter === 'IN_PROGRESS') matchesState = (t.status === 'In-Progress');
        if (activeFilter === 'MY_CLAIMS') matchesState = (t.handler && t.handler.empid === currentUser.empid);

        return matchesText && matchesState;
    });
    
    renderTicketGrid(filtered);
}

function renderTicketGrid(tickets) {
    const grid = document.getElementById('ticket-grid');
    if (tickets.length === 0) {
        grid.innerHTML = `<div class="col-span-full p-12 bg-white rounded-[2rem] text-center border-2 border-dashed border-slate-200 text-slate-400 font-medium">No signals match your criteria.</div>`;
        return;
    }

    let html = '';
    tickets.forEach(t => {
        const isClaimable = !t.handler_id && t.status === 'Open';
        const statusColor = t.status === 'Open' ? 'text-rose-500' : (t.status === 'In-Progress' ? 'text-amber-500' : 'text-emerald-500');
        const creatorName = t.creator ? t.creator.name : 'Unknown';
        
        // FIX: Accurate Outbound tagging logic based on exact EmpID
        let sourceTag = '';
        if (t.creator && t.creator.empid === currentUser.empid) {
            sourceTag = `<span class="px-2 py-1 bg-purple-100 text-purple-700 rounded-md text-[9px] font-black uppercase tracking-widest border border-purple-200">Outbound (Me)</span>`;
        } else if (currentUser.role === 'S.Admin' || currentUser.role === 'Admin') {
            sourceTag = `<span class="px-2 py-1 bg-slate-800 text-white rounded-md text-[9px] font-black uppercase tracking-widest">Global Oversight</span>`;
        } else {
            sourceTag = `<span class="px-2 py-1 bg-blue-100 text-blue-700 rounded-md text-[9px] font-black uppercase tracking-widest border border-blue-200">Inbound / Team</span>`;
        }

        const claimerText = t.handler ? `Locked: ${t.handler.name}` : `Unclaimed`;
        const claimerColor = t.handler ? 'text-slate-600' : 'text-amber-500';

        const starIcon = t.is_starred 
            ? `<svg class="w-6 h-6 text-amber-400 drop-shadow-sm" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>`
            : `<svg class="w-6 h-6 text-slate-300 hover:text-amber-400 transition-colors" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"/></svg>`;

        html += `
            <div class="bg-white p-6 rounded-[2rem] border ${t.is_starred ? 'border-amber-200 bg-amber-50/20' : 'border-slate-100'} shadow-sm hover:shadow-xl transition-all flex flex-col justify-between relative cursor-pointer" onclick="openTicketModal(${t.id})">
                <button onclick="event.stopPropagation(); toggleStar(${t.id}, ${!t.is_starred})" class="absolute top-6 right-6 z-10 focus:outline-none hover:scale-110 transition-transform">
                    ${starIcon}
                </button>
                <div class="pr-10">
                    <div class="flex items-center gap-2 mb-4 flex-wrap">
                        <span class="px-3 py-1 bg-slate-100 text-slate-600 rounded-lg text-xs font-black uppercase tracking-widest">#TKT-${t.id}</span>
                        ${sourceTag}
                    </div>
                    <h3 class="text-lg font-bold text-slate-900 mb-2 leading-tight">${t.title}</h3>
                    <p class="text-slate-500 text-sm line-clamp-2 mb-4 font-medium">${t.message}</p>
                </div>
                
                <div class="flex items-end justify-between pt-4 border-t border-slate-50">
                    <div class="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-tighter">
                        <span class="text-slate-400">From: ${creatorName}</span>
                        <span class="${claimerColor}">${claimerText}</span>
                        <span class="text-xs font-black ${statusColor} mt-1">${t.status}</span>
                    </div>
                    ${isClaimable ? `<button onclick="event.stopPropagation(); claimTicket(${t.id})" class="bg-slate-900 text-white px-5 py-2.5 rounded-xl text-xs font-black hover:bg-black transition-all shadow-md active:scale-95">Claim</button>` : ''}
                </div>
            </div>
        `;
    });
    grid.innerHTML = html;
}

// --- FULL SCREEN TICKET MODAL ---
function openTicketModal(id) {
    const t = globalTickets.find(x => x.id === id);
    if (!t) return;

    const existing = document.getElementById('ticket-modal');
    if (existing) existing.remove();

    const creatorName = t.creator ? t.creator.name : 'Unknown';
    const creatorEmp = t.creator ? t.creator.empid : '---';
    const handlerName = t.handler ? `${t.handler.name} (#${t.handler.empid})` : 'Unclaimed';
    
    // DECLARE ONCE HERE FOR THE WHOLE MODAL
    const amIHandler = t.handler && t.handler.empid === currentUser.empid;

    // MATCH THE TARGET DEPT ID TO ITS REAL NAME
    const targetDept = globalDepartments.find(d => d.id === t.target_dept_id);
    const deptName = targetDept ? targetDept.dept_name : `Dept #${t.target_dept_id}`;

    const canAdminOverride = ['S.Admin', 'Admin'].includes(currentUser.role) && t.handler_id;

    // --- 1. ENDORSEMENT BADGE ---
    let endorsementBadge = '';
    if (t.manager_approval === 'Approved') {
        endorsementBadge = `<span class="px-3 py-1 bg-emerald-50 text-emerald-700 rounded-lg text-[10px] font-black uppercase tracking-widest border border-emerald-200">✓ Endorsed by ${t.manager_approver ? t.manager_approver.name : 'Manager'}</span>`;
    } else if (t.manager_approval === 'Rejected') {
        endorsementBadge = `<span class="px-3 py-1 bg-rose-50 text-rose-700 rounded-lg text-[10px] font-black uppercase tracking-widest border border-rose-200">✕ Rejected by ${t.manager_approver ? t.manager_approver.name : 'Manager'}</span>`;
    } else {
        endorsementBadge = `<span class="px-3 py-1 bg-amber-50 text-amber-700 rounded-lg text-[10px] font-black uppercase tracking-widest border border-amber-200">⧖ Awaiting Endorsement</span>`;
    }

    // --- 2. MANAGER ACTION CONTROLS ---
    // Show buttons if user is a Leader/Admin, did NOT create the ticket, and is NOT the handler
    const canEndorse = ['Leader', 'Admin', 'S.Admin'].includes(currentUser.role) && (!t.creator || t.creator.empid !== currentUser.empid) && !amIHandler;
    let endorsementControls = '';
    
    if (canEndorse && t.manager_approval === 'Pending') {
        endorsementControls = `
            <div class="mb-6 p-4 bg-slate-50 border border-slate-200 rounded-2xl flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h4 class="text-xs font-black text-slate-800 uppercase tracking-widest">Managerial Review</h4>
                    <p class="text-[10px] text-slate-500 font-medium mt-0.5">Approve or reject this request for the receiving department.</p>
                </div>
                <div class="flex gap-2">
                    <button onclick="endorseTicket(${t.id}, 'Approved')" class="bg-emerald-500 text-white px-5 py-2.5 rounded-xl text-xs font-black hover:bg-emerald-600 transition-colors shadow-sm">Approve</button>
                    <button onclick="endorseTicket(${t.id}, 'Rejected')" class="bg-rose-500 text-white px-5 py-2.5 rounded-xl text-xs font-black hover:bg-rose-600 transition-colors shadow-sm">Reject</button>
                </div>
            </div>
        `;
    }

    // --- BUILD PROPER CHAT BUBBLES ---
    let commentsHtml = '<div class="space-y-4 mb-6 max-h-60 overflow-y-auto pr-4 flex flex-col">';
    if (t.comments && t.comments.length > 0) {
        t.comments.forEach(c => {
            const isMe = c.author && c.author.empid === currentUser.empid;
            const authorName = c.author ? c.author.name : 'Deleted User';
            const dateStr = new Date(c.timestamp).toLocaleString([], {month: 'short', day: 'numeric', hour: '2-digit', minute:'2-digit'});

            if (isMe) {
                // MY MESSAGES (Align Right, Blue Bubble)
                commentsHtml += `
                    <div class="self-end max-w-[85%]">
                        <div class="flex items-baseline justify-end gap-2 mb-1">
                            <span class="text-[9px] font-bold text-slate-300">${dateStr}</span>
                            <span class="text-[10px] font-black uppercase text-indigo-500">You</span>
                        </div>
                        <div class="bg-indigo-500 text-white p-3.5 rounded-2xl rounded-tr-sm shadow-sm text-sm font-medium">
                            ${c.message}
                        </div>
                    </div>
                `;
            } else {
                // OTHER'S MESSAGES (Align Left, Gray Bubble)
                commentsHtml += `
                    <div class="self-start max-w-[85%]">
                        <div class="flex items-baseline gap-2 mb-1">
                            <span class="text-[10px] font-black uppercase text-slate-400">${authorName}</span>
                            <span class="text-[9px] font-bold text-slate-300">${dateStr}</span>
                        </div>
                        <div class="bg-slate-100 text-slate-700 p-3.5 rounded-2xl rounded-tl-sm shadow-sm text-sm font-medium border border-slate-200/60">
                            ${c.message}
                        </div>
                    </div>
                `;
            }
        });
    } else {
        commentsHtml += `<p class="text-xs text-slate-400 font-bold italic text-center py-6 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200 w-full">No updates logged yet.</p>`;
    }
    commentsHtml += '</div>';
    
    // COMMENT INPUT LOCK LOGIC (Using the amIHandler defined at the top)
    if (amIHandler) {
        commentsHtml += `
            <div class="flex gap-2 mt-2">
                <input type="text" id="new-comment-input" placeholder="Type an update or reason for delay..." class="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 font-medium text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500">
                <button onclick="postComment(${t.id})" class="bg-indigo-500 text-white px-6 py-3 rounded-xl font-bold hover:bg-indigo-600 transition-colors shadow-sm">Send</button>
            </div>
        `;
    } else {
        commentsHtml += `
            <div class="mt-2 p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
                <p class="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Only the assigned handler can post updates here.</p>
            </div>
        `;
    }

    // --- MODAL HTML ---
    const modalHtml = `
    <div id="ticket-modal" class="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md" onclick="closeModal(event)">
        <div class="bg-white rounded-[2rem] w-full max-w-3xl max-h-[95vh] overflow-y-auto p-8 shadow-2xl relative border border-slate-100" onclick="event.stopPropagation()">
            <button onclick="document.getElementById('ticket-modal').remove()" class="absolute top-8 right-8 text-slate-400 hover:text-rose-500 transition-colors font-black text-2xl hover:scale-110">✕</button>
            
            <div class="flex flex-col md:flex-row justify-between items-start mb-6 gap-4 pr-10">
                <div class="flex flex-wrap gap-2 items-center">
                    <span class="px-3 py-1 bg-slate-900 text-white rounded-lg text-xs font-black uppercase tracking-widest shadow-sm">#TKT-${t.id}</span>
                    <span class="px-3 py-1 bg-slate-100 text-slate-600 rounded-lg text-xs font-black uppercase tracking-widest">${t.issue_type}</span>
                    <span class="px-3 py-1 bg-indigo-50 text-indigo-700 rounded-lg text-xs font-black uppercase tracking-widest border border-indigo-100">To: ${deptName}</span>
                    ${endorsementBadge}
                </div>
                <div class="text-left md:text-right border-l-2 md:border-l-0 md:border-r-2 border-indigo-500 pl-3 md:pr-3">
                    <p class="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Transmitter</p>
                    <p class="text-sm font-black text-slate-900">${creatorName} <span class="text-slate-400">#${creatorEmp}</span></p>
                </div>
            </div>

            ${endorsementControls}

            <h2 class="text-3xl font-black text-slate-900 mb-6 leading-tight">${t.title}</h2>
            
            <div class="bg-slate-50 p-6 rounded-2xl mb-6 text-slate-700 whitespace-pre-wrap font-medium border border-slate-200/60 leading-relaxed text-sm">
                ${t.message}
            </div>

            <div class="flex flex-wrap items-center justify-between mb-8 gap-4 bg-white p-4 border border-slate-100 rounded-2xl">
                <div>
                    <p class="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Current Handler</p>
                    <p class="text-sm font-black text-slate-900">${handlerName}</p>
                </div>
                ${t.attachment_path ? `
                    <a href="/${t.attachment_path}" target="_blank" class="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-50 text-indigo-600 rounded-xl hover:bg-indigo-100 font-bold text-sm transition-colors shadow-sm">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13"></path></svg>
                        View Attachment
                    </a>
                ` : '<span class="text-xs font-bold text-slate-400">No Media Attached</span>'}
            </div>

            <div class="mb-4">
                <h3 class="text-xs font-black text-slate-400 mb-4 uppercase tracking-widest border-b border-slate-100 pb-2">Communication Thread</h3>
                ${commentsHtml}
            </div>
            
            <div class="border-t border-slate-200 mt-6 bg-slate-50/50 -mx-8 -mb-8 p-6 rounded-b-[2rem]">
                <div class="flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div class="flex items-center gap-3 w-full sm:w-auto">
                        <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Status:</label>
                        <select id="modal-status-select" class="bg-white border border-slate-200 rounded-xl px-4 py-2.5 font-bold outline-none focus:ring-2 focus:ring-indigo-500 text-slate-700 shadow-sm cursor-pointer">
                            <option value="Open" ${t.status === 'Open' ? 'selected' : ''}>Open</option>
                            <option value="In-Progress" ${t.status === 'In-Progress' ? 'selected' : ''}>In-Progress</option>
                            <option value="Resolved" ${t.status === 'Resolved' ? 'selected' : ''}>Resolved</option>
                            <option value="Rejected" ${t.status === 'Rejected' ? 'selected' : ''}>Rejected</option>
                        </select>
                    </div>
                    
                    <div class="flex gap-3 w-full sm:w-auto">
                        ${canAdminOverride ? `
                            <button onclick="releaseClaim(${t.id})" class="flex-1 sm:flex-none bg-white text-rose-600 border border-rose-200 px-6 py-2.5 rounded-xl font-black hover:bg-rose-50 transition-all shadow-sm">
                                Release Claim
                            </button>
                        ` : ''}
                        <button onclick="updateTicketStatus(${t.id})" class="flex-1 sm:flex-none bg-slate-900 text-white px-8 py-2.5 rounded-xl font-black hover:bg-black transition-all shadow-md active:scale-95">
                            Save Status
                        </button>
                    </div>
                </div>
                ${canAdminOverride ? `<p class="text-[9px] text-slate-400 mt-4 font-bold uppercase text-center sm:text-right">Admin Override Active</p>` : ''}
            </div>
        </div>
    </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);
}
function closeModal(e) {
    if (e.target.id === 'ticket-modal') document.getElementById('ticket-modal').remove();
}

// --- NEW POST COMMENT UTILITY ---
async function postComment(ticketId) {
    const inputField = document.getElementById('new-comment-input');
    const message = inputField.value.trim();
    if (!message) return;

    const res = await fetch(`/api/tickets/${ticketId}/comments`, {
        method: 'POST',
        headers: { 
            'Authorization': `Bearer ${localStorage.getItem('token')}`,
            'Content-Type': 'application/json' 
        },
        body: JSON.stringify({ message: message })
    });

    if (res.ok) {
        await renderHome(document.getElementById('app-viewport'));
        openTicketModal(ticketId); 
    } else {
        alert("Failed to post update.");
    }
}

// --- UTILITIES & CRUD LOGIC ---
async function releaseClaim(id) {
    if(!confirm("Force-release this ticket? It will be sent back to the Open pool.")) return;
    const res = await fetch(`/api/tickets/${id}/release-claim`, { method: 'PATCH', headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` } });
    if (res.ok) { document.getElementById('ticket-modal').remove(); loadView('home'); } 
    else { const err = await res.json(); alert(err.detail); }
}

async function claimTicket(id) {
    const res = await fetch(`/api/tickets/${id}/claim`, { method: 'PATCH', headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` } });
    if (res.ok) loadView('home'); else { const err = await res.json(); alert(err.detail); }
}

async function updateTicketStatus(id) {
    const newStatus = document.getElementById('modal-status-select').value;
    const res = await fetch(`/api/tickets/${id}/status`, { method: 'PATCH', headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: newStatus }) });
    if (res.ok) { document.getElementById('ticket-modal').remove(); loadView('home'); } 
    else { const err = await res.json(); alert(err.detail); }
}

async function toggleStar(id, isStarred) {
    const res = await fetch(`/api/tickets/${id}/status`, { method: 'PATCH', headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ is_starred: isStarred }) });
    if (res.ok) loadView('home'); else alert("Unauthorized to star this ticket.");
}

// --- NEW ENDORSEMENT UTILITY ---
async function endorseTicket(id, status) {
    if(!confirm(`Are you sure you want to mark this request as ${status}?`)) return;
    const res = await fetch(`/api/tickets/${id}/manager-approval`, { 
        method: 'PATCH', 
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ manager_approval: status })
    });
    
    if (res.ok) { 
        document.getElementById('ticket-modal').remove(); 
        loadView('home'); 
    } else { 
        const err = await res.json(); 
        alert(err.detail); 
    }
}

// --- RAISE TICKET VIEW ---
async function renderRaiseTicket(viewport) {
    const res = await fetch('/api/users/departments');
    const depts = await res.json();
    viewport.innerHTML = `
        <div class="max-w-2xl mx-auto bg-white p-10 rounded-[3rem] border border-slate-100 shadow-xl relative overflow-hidden">
            <h2 class="text-3xl font-black mb-8 text-slate-900 tracking-tight">New Signal</h2>
            <form id="ticket-form" class="space-y-6 relative z-10">
                <select id="t-dept" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 focus:ring-2 focus:ring-blue-500 font-bold text-slate-700 outline-none">
                    ${depts.map(d => `<option value="${d.id}">${d.dept_name} (${d.dept_code})</option>`).join('')}
                </select>
                <div class="grid grid-cols-2 gap-4">
                    <input type="text" id="t-type" placeholder="Category" required class="bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 font-bold outline-none focus:ring-2 focus:ring-blue-500">
                    <input type="text" id="t-title" placeholder="Brief Subject" required class="bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 font-bold outline-none focus:ring-2 focus:ring-blue-500">
                </div>
                <textarea id="t-msg" rows="5" placeholder="Requirement details (Max 250 words)..." required class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 font-bold outline-none resize-none focus:ring-2 focus:ring-blue-500"></textarea>
                <div class="p-4 border-2 border-dashed border-slate-200 rounded-2xl flex items-center justify-between">
                    <span class="text-xs font-bold text-slate-400 uppercase">File (Max 25MB)</span>
                    <input type="file" id="t-file" class="text-xs font-bold text-blue-600 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:bg-blue-50 cursor-pointer">
                </div>
                <button type="submit" class="w-full bg-blue-600 text-white py-5 rounded-2xl font-black text-lg hover:bg-blue-700 active:scale-95 transition-all shadow-lg">TRANSMIT REQUEST</button>
            </form>
        </div>
    `;
    document.getElementById('ticket-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const formData = new FormData();
        formData.append('target_dept_id', document.getElementById('t-dept').value);
        formData.append('issue_type', document.getElementById('t-type').value);
        formData.append('title', document.getElementById('t-title').value);
        formData.append('message', document.getElementById('t-msg').value);
        if (document.getElementById('t-file').files[0]) formData.append('file', document.getElementById('t-file').files[0]);
        const res = await fetch('/api/tickets/', { method: 'POST', headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }, body: formData });
        if (res.ok) loadView('home'); else alert("Transmission Failed. Check word count and file size.");
    });
}

// --- ADMIN VIEW ---
async function renderAdmin(viewport) {
    const res = await fetch('/api/users/departments');
    const depts = await res.json();
    let deptOptions = depts.map(d => `<option value="${d.id}">${d.dept_code} - ${d.dept_name}</option>`).join('');

    viewport.innerHTML = `
        <div class="mb-8"><h2 class="text-3xl font-black text-slate-900 tracking-tight">System Control Matrix</h2></div>
        <div class="grid gap-8 lg:grid-cols-2">
            
            <div class="bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm">
                <h3 class="text-xl font-bold mb-6 flex items-center gap-2"><span class="w-3 h-3 rounded-full bg-indigo-500"></span> Register Department</h3>
                <form id="dept-form" class="space-y-4">
                    <input type="text" id="d-code" placeholder="Code (e.g. STR)" required class="w-full bg-slate-50 border rounded-xl px-4 py-3 font-bold">
                    <input type="text" id="d-name" placeholder="Full Name" required class="w-full bg-slate-50 border rounded-xl px-4 py-3 font-bold">
                    <button type="submit" class="w-full bg-indigo-500 text-white py-3.5 rounded-xl font-bold">Add Department</button>
                </form>
            </div>
            
            <div class="bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm">
                <h3 class="text-xl font-bold mb-6 flex items-center gap-2"><span class="w-3 h-3 rounded-full bg-rose-500"></span> Account Security</h3>
                <form id="reset-form" class="flex gap-2 mb-6">
                    <input type="number" id="r-empid" placeholder="Emp ID" required class="w-1/3 bg-slate-50 border rounded-xl px-4 py-3 font-bold">
                    <input type="password" id="r-pass" placeholder="New Password" required class="w-1/3 bg-slate-50 border rounded-xl px-4 py-3 font-bold">
                    <button type="submit" class="w-1/3 bg-slate-900 text-white rounded-xl font-bold">Reset</button>
                </form>
                <form id="toggle-form" class="flex gap-2 border-t border-slate-100 pt-6">
                    <input type="number" id="t-empid" placeholder="Target Emp ID" required class="w-2/3 bg-slate-50 border rounded-xl px-4 py-3 font-bold">
                    <button type="submit" class="w-1/3 bg-rose-500 text-white rounded-xl font-bold">Toggle Status</button>
                </form>
            </div>
            
            <div class="bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm lg:col-span-2">
                <h3 class="text-xl font-bold mb-6 flex items-center gap-2"><span class="w-3 h-3 rounded-full bg-emerald-500"></span> Onboard New Personnel</h3>
                <form id="user-form" class="grid grid-cols-2 gap-4">
                    <input type="number" id="u-empid" placeholder="Employee ID" required class="bg-slate-50 border rounded-xl px-4 py-3 font-bold">
                    <input type="text" id="u-name" placeholder="Full Name" required class="bg-slate-50 border rounded-xl px-4 py-3 font-bold">
                    <input type="email" id="u-email" placeholder="Email" class="bg-slate-50 border rounded-xl px-4 py-3 font-bold">
                    <input type="password" id="u-pass" placeholder="Password" required class="bg-slate-50 border rounded-xl px-4 py-3 font-bold">
                    <select id="u-role" class="bg-slate-50 border rounded-xl px-4 py-3 font-bold"><option value="Standard">Standard</option><option value="Leader">Leader</option><option value="Admin">Admin</option><option value="S.Admin">S.Admin</option></select>
                    <select id="u-dept" class="bg-slate-50 border rounded-xl px-4 py-3 font-bold"><option value="">No Dept</option>${deptOptions}</select>
                    <input type="number" id="u-report" placeholder="Reporting To EmpID" class="col-span-2 bg-slate-50 border rounded-xl px-4 py-3 font-bold">
                    <button type="submit" class="col-span-2 bg-emerald-500 text-white py-4 rounded-xl font-bold mt-2">Initialize Account</button>
                </form>
            </div>

            <div class="bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm lg:col-span-2">
                <h3 class="text-xl font-bold mb-2 flex items-center gap-2"><span class="w-3 h-3 rounded-full bg-amber-500"></span> Update Personnel File</h3>
                <p class="text-xs text-slate-400 mb-6 font-bold uppercase tracking-wide ml-5">Enter Target ID, then ONLY fill the fields you wish to change.</p>
                
                <form id="edit-user-form" class="grid grid-cols-2 gap-4">
                    <input type="number" id="e-empid" placeholder="Target Employee ID (Required)" required class="col-span-2 bg-amber-50 border border-amber-200 text-amber-900 placeholder-amber-700/50 rounded-xl px-4 py-3 font-black">
                    <input type="text" id="e-name" placeholder="New Full Name" class="bg-slate-50 border rounded-xl px-4 py-3 font-bold">
                    <input type="email" id="e-email" placeholder="New Email" class="bg-slate-50 border rounded-xl px-4 py-3 font-bold">
                    <select id="e-role" class="bg-slate-50 border rounded-xl px-4 py-3 font-bold text-slate-500">
                        <option value="">-- Change Role --</option>
                        <option value="Standard">Standard</option><option value="Leader">Leader</option><option value="Admin">Admin</option><option value="S.Admin">S.Admin</option>
                    </select>
                    <select id="e-dept" class="bg-slate-50 border rounded-xl px-4 py-3 font-bold text-slate-500">
                        <option value="">-- Change Dept --</option>
                        ${deptOptions}
                    </select>
                    <input type="number" id="e-report" placeholder="New Reporting To EmpID" class="col-span-2 bg-slate-50 border rounded-xl px-4 py-3 font-bold">
                    <button type="submit" class="col-span-2 bg-amber-500 text-white py-4 rounded-xl font-bold mt-2 shadow-md hover:bg-amber-600 transition-colors">Process Profile Update</button>
                </form>
            </div>
            
        </div>
    `;
    
    // Existing Listeners...
    document.getElementById('dept-form').addEventListener('submit', async (e) => { e.preventDefault(); const res = await fetch('/api/users/departments', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` }, body: JSON.stringify({ dept_code: document.getElementById('d-code').value, dept_name: document.getElementById('d-name').value }) }); if (res.ok) { loadView('admin'); } });
    document.getElementById('user-form').addEventListener('submit', async (e) => { e.preventDefault(); const payload = { empid: parseInt(document.getElementById('u-empid').value), name: document.getElementById('u-name').value, password: document.getElementById('u-pass').value, role: document.getElementById('u-role').value, email: document.getElementById('u-email').value || null, dept_id: parseInt(document.getElementById('u-dept').value) || null, reporting_to_id: parseInt(document.getElementById('u-report').value) || null }; const res = await fetch('/api/users/', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` }, body: JSON.stringify(payload) }); if (res.ok) { alert('Success!'); document.getElementById('user-form').reset(); } else { const err = await res.json(); alert(err.detail); } });
    document.getElementById('reset-form').addEventListener('submit', async (e) => { e.preventDefault(); const res = await fetch(`/api/users/${document.getElementById('r-empid').value}/reset-password`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` }, body: JSON.stringify({ new_password: document.getElementById('r-pass').value }) }); if (res.ok) alert('Password reset.'); });
    document.getElementById('toggle-form').addEventListener('submit', async (e) => { e.preventDefault(); const res = await fetch(`/api/users/${document.getElementById('t-empid').value}/toggle-status`, { method: 'PATCH', headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` } }); if (res.ok) alert('Toggled.'); });

    // NEW LISTENER: Update User Profile
    document.getElementById('edit-user-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const targetId = document.getElementById('e-empid').value;
        const payload = {}; // Only add fields if they typed something
        
        if(document.getElementById('e-name').value) payload.name = document.getElementById('e-name').value;
        if(document.getElementById('e-email').value) payload.email = document.getElementById('e-email').value;
        if(document.getElementById('e-role').value) payload.role = document.getElementById('e-role').value;
        if(document.getElementById('e-dept').value) payload.dept_id = parseInt(document.getElementById('e-dept').value);
        if(document.getElementById('e-report').value) payload.reporting_to_id = parseInt(document.getElementById('e-report').value);

        if(Object.keys(payload).length === 0) { alert("You didn't enter anything to update!"); return; }

        const res = await fetch(`/api/users/${targetId}/profile`, { 
            method: 'PUT', 
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` }, 
            body: JSON.stringify(payload) 
        });
        
        if (res.ok) { 
            alert('Personnel file successfully updated and audited!'); 
            document.getElementById('edit-user-form').reset(); 
        } else { 
            const err = await res.json(); 
            alert(`Update Failed: ${err.detail}`); 
        }
    });
}

function logout() { localStorage.removeItem('token'); window.location.href = '/login'; }