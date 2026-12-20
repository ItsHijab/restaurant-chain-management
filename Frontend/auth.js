// auth.js - login state, logout button, role-based page access
(function () {
    const STAFF = ['super_admin', 'branch_manager', 'staff'];
    const ADMIN = ['super_admin', 'branch_manager'];

    function getPayload() {
        const token = localStorage.getItem('authToken');
        if (!token) return null;
        try {
            const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
            if (p.exp && p.exp * 1000 < Date.now()) {          // expired token
                localStorage.removeItem('authToken');
                localStorage.removeItem('user');
                return null;
            }
            return p;
        } catch (e) { return null; }
    }

    const payload = getPayload();
    const role = payload ? payload.role : null;

    // 1. Page guard: <script src="auth.js" data-guard="staff|admin"></script>
    const guard = document.currentScript && document.currentScript.dataset.guard;
    if (guard) {
        const allowed = guard === 'super' ? ['super_admin'] : (guard === 'admin' ? ADMIN : STAFF);
        if (!allowed.includes(role)) {
            alert(payload ? 'Access denied: you are not allowed to open this page.' : 'Please login first.');
            location.replace('home.html');
            return;
        }
    }

    // 2. Logout for every page
    window.logout = function () {
        localStorage.removeItem('authToken');
        localStorage.removeItem('user');
        localStorage.removeItem('cart');
        location.replace('home.html');
    };

    // 3. Navbar: hide what this user shouldn't see, add Logout
    function updateNav() {
        const hide = (sel) => document.querySelectorAll(sel).forEach(a => a.style.display = 'none');

        if (!STAFF.includes(role)) hide('a[href*="dashboard.html"]');
        if (!ADMIN.includes(role)) hide('a[href*="admin.html"]');
        if (!STAFF.includes(role)) hide('a[href*="inventory.html"]');
        if (!ADMIN.includes(role)) hide('a[href*="reports.html"]');
        if (!ADMIN.includes(role)) hide('a[href*="employees.html"], a[href*="logs.html"]');
        if (role !== 'super_admin') hide('a[href*="backup.html"]');

        const nav = document.querySelector('.nav-links');
        if (payload) {
            hide('.nav-links a[href*="#login"], .nav-links a[href*="signup.html"]');
            if (nav && !document.getElementById('logoutBtn')) {
                const a = document.createElement('a');
                a.href = '#';
                a.id = 'logoutBtn';
                a.className = 'nav-link-item';
                a.textContent = 'Logout';
                a.addEventListener('click', (e) => { e.preventDefault(); window.logout(); });
                nav.appendChild(a);
            }
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', updateNav);
    else updateNav();
})();
