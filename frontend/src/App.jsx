import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import './App.css';

const API_ROOT = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const api = axios.create({ baseURL: API_ROOT });
const PAGES = [
  ['overview', '⌂', 'Overview'],
  ['products', '▦', 'Products'],
  ['movements', '↕', 'Stock history'],
  ['categories', '◇', 'Categories'],
  ['suppliers', '♧', 'Suppliers'],
  ['users', '♙', 'Team access'],
  ['profile', '◉', 'Profile'],
];
const EMPTY_PRODUCT = {
  name: '', sku: '', quantity: '0', price: '', reorderLevel: '5', category: '', supplier: '',
};
const EMPTY_SUPPLIER = { name: '', email: '', phone: '' };
const currency = (value) => `₱${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const getError = (error, fallback) => error.response?.data?.message || fallback;

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('stockflow-token') || '');
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(Boolean(localStorage.getItem('stockflow-token')));
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ fullName: '', email: '', password: '' });
  const [page, setPage] = useState('overview');
  const [products, setProducts] = useState([]);
  const [productPage, setProductPage] = useState(1);
  const [productPages, setProductPages] = useState(1);
  const [productTotal, setProductTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [lowStockFilter, setLowStockFilter] = useState(false);
  const [sort, setSort] = useState('updated');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [categories, setCategories] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [movements, setMovements] = useState([]);
  const [movementPage, setMovementPage] = useState(1);
  const [movementPages, setMovementPages] = useState(1);
  const [users, setUsers] = useState([]);
  const [formData, setFormData] = useState(EMPTY_PRODUCT);
  const [editingProduct, setEditingProduct] = useState(null);
  const [movementTarget, setMovementTarget] = useState(null);
  const [movementForm, setMovementForm] = useState({ type: 'Stock-In', quantity: '', reason: '' });
  const [categoryName, setCategoryName] = useState('');
  const [supplierForm, setSupplierForm] = useState(EMPTY_SUPPLIER);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [profileForm, setProfileForm] = useState({ fullName: '', phone: '' });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const isAdmin = user?.role === 'Admin';
  const canManage = user?.role === 'Admin' || user?.role === 'Manager';
  const authHeaders = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  useEffect(() => {
    if (token) api.defaults.headers.common.Authorization = `Bearer ${token}`;
    else delete api.defaults.headers.common.Authorization;
  }, [token]);

  const logout = useCallback((message = '') => {
    localStorage.removeItem('stockflow-token');
    setToken('');
    setUser(null);
    setProducts([]);
    setAnalytics(null);
    setNotice(message);
  }, []);

  useEffect(() => {
    if (!token) {
      setAuthLoading(false);
      return undefined;
    }
    let active = true;
    api.get('/auth/me', { headers: authHeaders })
      .then(({ data }) => {
        if (active) {
          setUser(data.user);
          setProfileForm({ fullName: data.user.fullName, phone: data.user.phone || '' });
        }
      })
      .catch((requestError) => {
        if (active) logout(requestError.response?.status === 401 ? 'Your session expired. Please sign in.' : '');
      })
      .finally(() => { if (active) setAuthLoading(false); });
    return () => { active = false; };
  }, [token, authHeaders, logout]);

  const reportError = useCallback((requestError, fallback) => {
    if (requestError.response?.status === 401) {
      logout('Your session expired. Please sign in again.');
      return;
    }
    setError(getError(requestError, fallback));
  }, [logout]);

  const loadProducts = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const params = {
        page: productPage,
        limit: 10,
        search,
        sort,
        lowStock: lowStockFilter ? 'true' : '',
        category: categoryFilter,
        includeArchived: includeArchived && isAdmin ? 'true' : '',
      };
      const { data } = await api.get('/products', { params });
      setProducts(data.items);
      setProductTotal(data.total);
      setProductPages(Math.max(1, data.pages));
    } catch (requestError) {
      reportError(requestError, 'Could not load products.');
    } finally {
      setLoading(false);
    }
  }, [token, productPage, search, sort, lowStockFilter, categoryFilter, includeArchived, isAdmin, reportError]);

  const loadAnalytics = useCallback(async () => {
    if (!token) return;
    try {
      const { data } = await api.get('/analytics');
      setAnalytics(data);
    } catch (requestError) {
      reportError(requestError, 'Could not load dashboard analytics.');
    }
  }, [token, reportError]);

  const loadReferenceData = useCallback(async () => {
    if (!token) return;
    try {
      const [categoryResponse, supplierResponse] = await Promise.all([
        api.get('/categories'), api.get('/suppliers'),
      ]);
      setCategories(categoryResponse.data);
      setSuppliers(supplierResponse.data);
    } catch (requestError) {
      reportError(requestError, 'Could not load catalog data.');
    }
  }, [token, reportError]);

  const loadMovements = useCallback(async () => {
    if (!token) return;
    try {
      const { data } = await api.get('/movements', { params: { page: movementPage, limit: 15 } });
      setMovements(data.items);
      setMovementPages(Math.max(1, data.pages));
    } catch (requestError) {
      reportError(requestError, 'Could not load stock history.');
    }
  }, [token, movementPage, reportError]);

  const loadUsers = useCallback(async () => {
    if (!token || !isAdmin) return;
    try {
      const { data } = await api.get('/auth/users');
      setUsers(data);
    } catch (requestError) {
      reportError(requestError, 'Could not load team members.');
    }
  }, [token, isAdmin, reportError]);

  useEffect(() => { loadProducts(); }, [loadProducts]);
  useEffect(() => { loadAnalytics(); }, [loadAnalytics]);
  useEffect(() => { loadReferenceData(); }, [loadReferenceData]);
  useEffect(() => { loadMovements(); }, [loadMovements]);
  useEffect(() => { loadUsers(); }, [loadUsers]);

  useEffect(() => {
    if (!notice && !error) return undefined;
    const timer = window.setTimeout(() => { setNotice(''); setError(''); }, 5000);
    return () => window.clearTimeout(timer);
  }, [notice, error]);

  const refreshInventory = async () => {
    await Promise.all([loadProducts(), loadAnalytics(), loadMovements()]);
  };

  const handleAuth = async (event) => {
    event.preventDefault();
    setError('');
    try {
      const path = authMode === 'login' ? '/auth/login' : '/auth/register';
      const { data } = await api.post(path, authForm);
      localStorage.setItem('stockflow-token', data.token);
      setToken(data.token);
      setUser(data.user);
      setProfileForm({ fullName: data.user.fullName, phone: data.user.phone || '' });
      setNotice(authMode === 'login' ? 'Signed in successfully.' : 'Account created. Your role is Viewer until an administrator changes it.');
      setPage('overview');
    } catch (requestError) {
      setError(getError(requestError, 'Could not authenticate.'));
    }
  };

  const handleProductSave = async (event) => {
    event.preventDefault();
    try {
      const payload = {
        ...formData,
        quantity: Number(formData.quantity),
        price: Number(formData.price),
        reorderLevel: Number(formData.reorderLevel),
      };
      if (editingProduct) {
        delete payload.quantity;
        await api.put(`/products/${editingProduct._id}`, payload);
        setNotice('Product details updated.');
      } else {
        await api.post('/products', payload);
        setNotice('Product added. Opening stock has been recorded in history.');
      }
      setFormData(EMPTY_PRODUCT);
      setEditingProduct(null);
      setError('');
      await refreshInventory();
    } catch (requestError) {
      reportError(requestError, 'Could not save product.');
    }
  };

  const editProduct = (product) => {
    setFormData({
      name: product.name,
      sku: product.sku || '',
      quantity: String(product.quantity),
      price: String(product.price),
      reorderLevel: String(product.reorderLevel ?? 5),
      category: product.category?._id || product.category || '',
      supplier: product.supplier?._id || product.supplier || '',
    });
    setEditingProduct(product);
  };

  const archiveProduct = async (product) => {
    if (!window.confirm(`Archive ${product.name}? Its movement history will remain available.`)) return;
    try {
      await api.delete(`/products/${product._id}`);
      setNotice('Product archived. Its history was preserved.');
      await refreshInventory();
    } catch (requestError) {
      reportError(requestError, 'Could not archive product.');
    }
  };

  const restoreProduct = async (product) => {
    try {
      await api.post(`/products/${product._id}/restore`);
      setNotice('Product restored to active inventory.');
      await refreshInventory();
    } catch (requestError) {
      reportError(requestError, 'Could not restore product.');
    }
  };

  const openMovement = (product) => {
    setMovementTarget(product);
    setMovementForm({ type: 'Stock-In', quantity: '', reason: '' });
  };

  const saveMovement = async (event) => {
    event.preventDefault();
    try {
      await api.post(`/movements/${movementTarget._id}`, {
        ...movementForm,
        quantity: Number(movementForm.quantity),
      });
      setMovementTarget(null);
      setNotice('Stock movement recorded in the audit history.');
      await refreshInventory();
    } catch (requestError) {
      reportError(requestError, 'Could not record stock movement.');
    }
  };

  const addCategory = async (event) => {
    event.preventDefault();
    try {
      await api.post('/categories', { name: categoryName });
      setCategoryName('');
      setNotice('Category added.');
      await loadReferenceData();
    } catch (requestError) {
      reportError(requestError, 'Could not add category.');
    }
  };

  const removeCategory = async (item) => {
    try {
      await api.delete(`/categories/${item._id}`);
      setNotice('Category deleted.');
      await loadReferenceData();
    } catch (requestError) {
      reportError(requestError, 'Could not delete category.');
    }
  };

  const saveSupplier = async (event) => {
    event.preventDefault();
    try {
      if (editingSupplier) await api.put(`/suppliers/${editingSupplier._id}`, supplierForm);
      else await api.post('/suppliers', supplierForm);
      setSupplierForm(EMPTY_SUPPLIER);
      setEditingSupplier(null);
      setNotice(editingSupplier ? 'Supplier updated.' : 'Supplier added.');
      await loadReferenceData();
    } catch (requestError) {
      reportError(requestError, 'Could not save supplier.');
    }
  };

  const removeSupplier = async (supplier) => {
    try {
      await api.delete(`/suppliers/${supplier._id}`);
      setNotice('Supplier deleted.');
      await loadReferenceData();
    } catch (requestError) {
      reportError(requestError, 'Could not delete supplier.');
    }
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    try {
      const { data } = await api.put('/auth/me', profileForm);
      setUser(data.user);
      setNotice('Profile saved.');
    } catch (requestError) {
      reportError(requestError, 'Could not update profile.');
    }
  };

  const updateRole = async (account, role) => {
    try {
      const { data } = await api.patch(`/auth/users/${account.id}/role`, { role });
      setUsers((current) => current.map((item) => item.id === account.id ? data.user : item));
      if (account.id === user.id) {
        setUser(data.user);
        if (role !== 'Admin') setPage('overview');
      }
      setNotice(`Updated ${account.email} to ${role}.`);
    } catch (requestError) {
      reportError(requestError, 'Could not update user role.');
    }
  };

  const exportReport = async (format) => {
    try {
      const response = await api.get('/analytics/export', {
        params: { format },
        responseType: 'blob',
      });
      const extension = format === 'excel' ? 'xls' : 'csv';
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `stockflow-inventory.${extension}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      reportError(requestError, 'Could not export inventory report.');
    }
  };

  const visibleNav = PAGES.filter(([key]) => key !== 'users' || isAdmin);
  const categoryChart = Object.entries(analytics?.categoryUnits || {});
  const maxCategoryUnits = Math.max(1, ...categoryChart.map(([, value]) => value));

  if (authLoading) return <div className="auth-loading">Loading your secure StockFlow session…</div>;

  if (!token || !user) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <div className="auth-brand"><span className="brand-mark">S</span><span>StockFlow</span></div>
          <p className="eyebrow">INVENTORY ASSURANCE</p>
          <h1>{authMode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
          <p className="auth-subtitle">Securely manage inventory, access, and stock movement records.</p>
          {(notice || error) && <div className={`auth-message ${error ? 'error-message' : ''}`} role={error ? 'alert' : 'status'}>{error || notice}</div>}
          <form onSubmit={handleAuth} className="auth-form">
            {authMode === 'register' && (
              <label>Full name<input autoComplete="name" value={authForm.fullName} onChange={(event) => setAuthForm({ ...authForm, fullName: event.target.value })} required minLength="2" maxLength="100" /></label>
            )}
            <label>Email address<input type="email" autoComplete="email" value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} required /></label>
            <label>Password<input type="password" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} required minLength={authMode === 'register' ? 10 : 1} maxLength="72" /></label>
            {authMode === 'register' && <p className="profile-note">New accounts start with Viewer access. An administrator can promote your role.</p>}
            <button type="submit" className="primary-button full-button">{authMode === 'login' ? 'Sign in' : 'Create account'}</button>
          </form>
          <button className="text-button auth-switch" onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setError(''); }}>
            {authMode === 'login' ? 'Need an account? Register' : 'Already registered? Sign in'}
          </button>
          {authMode === 'login' && <p className="auth-help">First administrator? Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD in the backend environment.</p>}
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">S</span><span>StockFlow</span></div>
        <nav className="nav-links" aria-label="Main navigation">
          {visibleNav.map(([key, icon, label]) => (
            <button key={key} className={`nav-link ${page === key ? 'active' : ''}`} onClick={() => setPage(key)}>
              <span className="nav-icon">{icon}</span>{label}
              {key === 'overview' && analytics?.lowStockCount > 0 && <span className="nav-badge">{analytics.lowStockCount}</span>}
            </button>
          ))}
          <button className="nav-link responsive-signout" onClick={() => logout('You have signed out.')}><span className="nav-icon">↪</span>Sign out</button>
        </nav>
        <div className="sidebar-footer">
          <div className="avatar">{(user.fullName || 'U').split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</div>
          <div className="sidebar-user"><strong>{user.fullName}</strong><span>{user.role}</span></div>
          <button className="logout-button" onClick={() => logout('You have signed out.')}>Sign out</button>
        </div>
      </aside>

      <main className="main-content">
        {(notice || error) && (
          <div className={`app-message ${error ? 'error-message' : ''}`} role={error ? 'alert' : 'status'}>
            <span>{error || notice}</span>
            <button type="button" aria-label="Dismiss message" onClick={() => { setNotice(''); setError(''); }}>×</button>
          </div>
        )}

        {page === 'overview' && (
          <section className="page">
            <div className="page-heading">
              <div><p className="eyebrow">OVERVIEW</p><h1>Welcome back, {user.fullName.split(/\s+/)[0]}</h1><p className="subtitle">Your inventory status and operational activity at a glance.</p></div>
              <div className="heading-actions"><button className="secondary-button" onClick={() => window.print()}>Print / PDF</button><button className="secondary-button" onClick={() => exportReport('excel')}>Excel</button><button className="primary-button" onClick={() => exportReport('csv')}>Export CSV</button></div>
            </div>
            {analytics?.lowStockCount > 0 && (
              <div className="alert-banner"><strong>Low-stock alert: {analytics.lowStockCount} product{analytics.lowStockCount === 1 ? '' : 's'} at or below reorder point.</strong><button className="text-button" onClick={() => { setLowStockFilter(true); setProductPage(1); setPage('products'); }}>Review items →</button></div>
            )}
            <div className="stats-grid">
              <Stat icon="▦" color="blue" label="Active products" value={analytics?.productCount ?? '—'} />
              <Stat icon="◫" color="violet" label="Units in stock" value={analytics?.totalUnits?.toLocaleString() ?? '—'} />
              <Stat icon="₱" color="green" label="Stock value" value={currency(analytics?.inventoryValue)} />
              <Stat icon="!" color="amber" label="Low stock" value={analytics?.lowStockCount ?? '—'} />
            </div>
            <div className="dashboard-grid">
              <article className="panel">
                <div className="panel-header"><div><p className="eyebrow">CATALOG</p><h2>Recently updated</h2></div><button className="text-button" onClick={() => setPage('products')}>All products →</button></div>
                <div className="recent-list">
                  {(analytics?.recentlyUpdated || []).length === 0 ? <p className="empty-state">No active products yet.</p> : analytics.recentlyUpdated.map((product) => (
                    <div className="recent-row" key={product._id}><div className="product-avatar">{product.name[0]?.toUpperCase()}</div><div className="recent-name"><strong>{product.name}</strong><span>{product.sku || 'No SKU'} · {product.quantity} units</span></div><strong>{currency(Number(product.price) * Number(product.quantity))}</strong></div>
                  ))}
                </div>
              </article>
              <article className="panel chart-panel">
                <div className="panel-header"><div><p className="eyebrow">STOCK LEVELS</p><h2>Category units</h2></div></div>
                {categoryChart.length === 0 ? <p className="empty-state">Add categories to see stock distribution.</p> : (
                  <div className="bar-chart">{categoryChart.map(([name, value]) => (
                    <div className="bar-row" key={name}><span title={name}>{name}</span><div className="bar-track"><div className="bar-fill" style={{ width: `${(value / maxCategoryUnits) * 100}%` }} /></div><strong>{value}</strong></div>
                  ))}</div>
                )}
              </article>
            </div>
            <article className="panel dashboard-history">
              <div className="panel-header"><div><p className="eyebrow">AUDIT TRAIL</p><h2>Recent stock movements</h2></div><button className="text-button" onClick={() => setPage('movements')}>Full history →</button></div>
              <MovementTable items={analytics?.recentMovements || []} />
            </article>
            {(analytics?.lowStockProducts || []).length > 0 && (
              <article className="panel low-stock-panel">
                <div className="panel-header"><div><p className="eyebrow">REORDER</p><h2>Low-stock items</h2></div><button className="text-button" onClick={() => { setLowStockFilter(true); setProductPage(1); setPage('products'); }}>Review all →</button></div>
                <div className="low-stock-list">{analytics.lowStockProducts.map((product) => <div key={product._id}><strong>{product.name}</strong><span>{product.quantity} left · reorder at {product.reorderLevel}</span></div>)}</div>
              </article>
            )}
          </section>
        )}

        {page === 'products' && (
          <section className="page">
            <div className="page-heading"><div><p className="eyebrow">CATALOG</p><h1>Products</h1><p className="subtitle">Manage SKUs, stock levels, categories, and suppliers.</p></div>
              <div className="heading-actions"><button className="secondary-button" onClick={() => exportReport('excel')}>Excel report</button><button className="secondary-button" onClick={() => exportReport('csv')}>CSV report</button></div>
            </div>
            <div className="products-layout">
              <article className="panel form-panel">
                <div className="panel-header"><h2>{editingProduct ? 'Edit product' : 'Add a product'}</h2></div>
                {!canManage ? <p className="empty-state">Viewer access is read-only.</p> : (
                  <form onSubmit={handleProductSave}>
                    <label>Product name<input value={formData.name} onChange={(event) => setFormData({ ...formData, name: event.target.value })} required maxLength="120" /></label>
                    <label>SKU<input value={formData.sku} onChange={(event) => setFormData({ ...formData, sku: event.target.value.toUpperCase() })} placeholder="Auto-generated if blank" maxLength="40" /></label>
                    {!editingProduct && <label>Opening quantity<input type="number" min="0" step="1" value={formData.quantity} onChange={(event) => setFormData({ ...formData, quantity: event.target.value })} required /></label>}
                    <label>Unit price (₱)<input type="number" min="0" step="0.01" value={formData.price} onChange={(event) => setFormData({ ...formData, price: event.target.value })} required /></label>
                    <label>Reorder point<input type="number" min="0" step="1" value={formData.reorderLevel} onChange={(event) => setFormData({ ...formData, reorderLevel: event.target.value })} required /></label>
                    <label>Category<select value={formData.category} onChange={(event) => setFormData({ ...formData, category: event.target.value })}><option value="">Uncategorized</option>{categories.map((item) => <option value={item._id} key={item._id}>{item.name}</option>)}</select></label>
                    <label>Supplier<select value={formData.supplier} onChange={(event) => setFormData({ ...formData, supplier: event.target.value })}><option value="">No supplier</option>{suppliers.map((item) => <option value={item._id} key={item._id}>{item.name}</option>)}</select></label>
                    {editingProduct && <p className="profile-note">Use Record movement to change inventory quantity; this preserves the stock audit trail.</p>}
                    <button className="primary-button full-button" type="submit">{editingProduct ? 'Save product' : 'Add product'}</button>
                    {editingProduct && <button className="cancel-button" type="button" onClick={() => { setEditingProduct(null); setFormData(EMPTY_PRODUCT); }}>Cancel</button>}
                  </form>
                )}
              </article>
              <article className="panel catalog-panel">
                <div className="catalog-toolbar catalog-toolbar-advanced">
                  <div><h2>{includeArchived ? 'Archived inventory' : 'Inventory'}</h2><span>{productTotal} products</span></div>
                  <input className="search-input" type="search" placeholder="Search name or SKU" value={search} onChange={(event) => { setProductPage(1); setSearch(event.target.value); }} />
                  <select aria-label="Filter by category" value={categoryFilter} onChange={(event) => { setProductPage(1); setCategoryFilter(event.target.value); }}><option value="">All categories</option>{categories.map((item) => <option value={item._id} key={item._id}>{item.name}</option>)}</select>
                  <select aria-label="Sort products" value={sort} onChange={(event) => setSort(event.target.value)}><option value="updated">Recently updated</option><option value="name">Name</option><option value="quantity">Lowest stock</option><option value="quantity_desc">Highest quantity</option></select>
                  <label className="inline-filter"><input type="checkbox" checked={lowStockFilter} onChange={(event) => { setProductPage(1); setLowStockFilter(event.target.checked); }} />Low stock</label>
                  {isAdmin && <label className="inline-filter"><input type="checkbox" checked={includeArchived} onChange={(event) => { setProductPage(1); setIncludeArchived(event.target.checked); }} />Archived</label>}
                </div>
                {loading ? <p className="empty-state">Loading products…</p> : products.length === 0 ? <p className="empty-state">{includeArchived ? 'No archived products.' : productTotal === 0 && !search && !lowStockFilter ? 'No products yet.' : 'No products match these filters.'}</p> : (
                  <div className="table-wrap">
                    <table><thead><tr><th>Product / SKU</th><th>Category</th><th>Stock</th><th>Unit price</th><th>Status</th><th>Actions</th></tr></thead>
                      <tbody>{products.map((product) => {
                        const low = Number(product.quantity) <= Number(product.reorderLevel ?? 5);
                        return <tr key={product._id}>
                          <td><div className="table-product"><div className="product-avatar">{product.name[0]?.toUpperCase()}</div><div><strong>{product.name}</strong><small>{product.sku || '—'}</small></div></div></td>
                          <td>{product.category?.name || '—'}</td><td>{product.quantity} <small>/ {product.reorderLevel ?? 5}</small></td><td>{currency(product.price)}</td>
                          <td><span className={`status ${low ? 'low-status' : ''}`}>{low ? 'Reorder' : 'In stock'}</span></td>
                          <td><div className="row-actions">{includeArchived ? <button onClick={() => restoreProduct(product)}>Restore</button> : <>{canManage && <><button onClick={() => editProduct(product)}>Edit</button><button onClick={() => openMovement(product)}>Stock</button></>}{isAdmin && <button className="delete-button" onClick={() => archiveProduct(product)}>Archive</button>}</>}</div></td>
                        </tr>;
                      })}</tbody>
                    </table>
                  </div>
                )}
                <Pagination page={productPage} pages={productPages} setPage={setProductPage} />
              </article>
            </div>
          </section>
        )}

        {page === 'movements' && (
          <section className="page">
            <div className="page-heading"><div><p className="eyebrow">INVENTORY JOURNAL</p><h1>Stock history</h1><p className="subtitle">Every quantity change is attributed, timestamped, and retained.</p></div></div>
            <article className="panel">
              <div className="panel-header"><div><h2>Movement log</h2><p className="subtitle">Opening stock, incoming stock, outgoing stock, and adjustments.</p></div></div>
              <MovementTable items={movements} />
              <Pagination page={movementPage} pages={movementPages} setPage={setMovementPage} />
            </article>
          </section>
        )}

        {page === 'categories' && (
          <section className="page">
            <div className="page-heading"><div><p className="eyebrow">CATALOG SETUP</p><h1>Categories</h1><p className="subtitle">Group products for operational reporting.</p></div></div>
            <div className="management-layout">
              {canManage && <article className="panel form-panel"><div className="panel-header"><h2>Add category</h2></div><form onSubmit={addCategory}><label>Category name<input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} required maxLength="80" /></label><button className="primary-button full-button">Add category</button></form></article>}
              <article className="panel"><div className="panel-header"><h2>Category list</h2><span>{categories.length} total</span></div><div className="management-list">{categories.map((item) => <div key={item._id}><strong>{item.name}</strong>{canManage && <button className="delete-button" onClick={() => removeCategory(item)}>Delete</button>}</div>)}{categories.length === 0 && <p className="empty-state">No categories created.</p>}</div></article>
            </div>
          </section>
        )}

        {page === 'suppliers' && (
          <section className="page">
            <div className="page-heading"><div><p className="eyebrow">PARTNERS</p><h1>Suppliers</h1><p className="subtitle">Maintain supplier contacts and link them to products.</p></div></div>
            <div className="management-layout">
              {canManage && <article className="panel form-panel"><div className="panel-header"><h2>{editingSupplier ? 'Edit supplier' : 'Add supplier'}</h2></div><form onSubmit={saveSupplier}><label>Supplier name<input value={supplierForm.name} onChange={(event) => setSupplierForm({ ...supplierForm, name: event.target.value })} required maxLength="120" /></label><label>Email<input type="email" value={supplierForm.email} onChange={(event) => setSupplierForm({ ...supplierForm, email: event.target.value })} /></label><label>Phone<input type="tel" value={supplierForm.phone} onChange={(event) => setSupplierForm({ ...supplierForm, phone: event.target.value })} /></label><button className="primary-button full-button">{editingSupplier ? 'Save supplier' : 'Add supplier'}</button>{editingSupplier && <button type="button" className="cancel-button" onClick={() => { setEditingSupplier(null); setSupplierForm(EMPTY_SUPPLIER); }}>Cancel</button>}</form></article>}
              <article className="panel"><div className="panel-header"><h2>Supplier directory</h2><span>{suppliers.length} total</span></div><div className="management-list">{suppliers.map((supplier) => <div key={supplier._id}><div><strong>{supplier.name}</strong><small>{supplier.email || 'No email'}{supplier.phone ? ` · ${supplier.phone}` : ''}</small></div>{canManage && <div className="supplier-actions"><button onClick={() => { setEditingSupplier(supplier); setSupplierForm({ name: supplier.name, email: supplier.email || '', phone: supplier.phone || '' }); }}>Edit</button><button className="delete-button" onClick={() => removeSupplier(supplier)}>Delete</button></div>}</div>)}{suppliers.length === 0 && <p className="empty-state">No suppliers added.</p>}</div></article>
            </div>
          </section>
        )}

        {page === 'users' && isAdmin && (
          <section className="page">
            <div className="page-heading"><div><p className="eyebrow">ACCESS CONTROL</p><h1>Team access</h1><p className="subtitle">Assign the least-privilege role required for each account.</p></div></div>
            <article className="panel"><div className="panel-header"><div><h2>Registered accounts</h2><p className="subtitle">New registrations receive Viewer access by default.</p></div></div>
              <div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Change role</th></tr></thead><tbody>{users.map((account) => <tr key={account.id}><td>{account.fullName}</td><td>{account.email}</td><td><span className="status">{account.role}</span></td><td><select value={account.role} onChange={(event) => updateRole(account, event.target.value)}><option>Viewer</option><option>Manager</option><option>Admin</option></select></td></tr>)}</tbody></table></div>
            </article>
          </section>
        )}

        {page === 'profile' && (
          <section className="page">
            <div className="page-heading"><div><p className="eyebrow">ACCOUNT</p><h1>Your profile</h1><p className="subtitle">Manage the account information associated with audit records.</p></div></div>
            <div className="profile-layout"><article className="panel profile-summary"><div className="profile-avatar">{(user.fullName || 'U').split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</div><h2>{user.fullName}</h2><p>{user.role}</p><span>{user.email}</span></article>
              <article className="panel profile-form-panel"><div className="panel-header"><h2>Personal information</h2></div><form onSubmit={saveProfile}><label>Full name<input value={profileForm.fullName} onChange={(event) => setProfileForm({ ...profileForm, fullName: event.target.value })} required maxLength="100" /></label><label>Email address<input type="email" value={user.email} readOnly /></label><label>Phone number<input type="tel" value={profileForm.phone} onChange={(event) => setProfileForm({ ...profileForm, phone: event.target.value })} maxLength="40" /></label><label>Role<input value={user.role} readOnly /></label><button className="primary-button">Save profile</button><p className="profile-note">Passwords are stored as salted hashes. Your role can only be changed by an administrator.</p></form></article>
            </div>
          </section>
        )}
      </main>

      {movementTarget && (
        <div className="modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setMovementTarget(null); }}>
          <section className="panel movement-modal" role="dialog" aria-modal="true" aria-labelledby="movement-title">
            <div className="panel-header"><div><p className="eyebrow">AUDITABLE CHANGE</p><h2 id="movement-title">Record stock movement</h2><p className="subtitle">{movementTarget.name} · current stock {movementTarget.quantity}</p></div><button className="modal-close" onClick={() => setMovementTarget(null)} aria-label="Close">×</button></div>
            <form onSubmit={saveMovement}>
              <label>Movement type<select value={movementForm.type} onChange={(event) => setMovementForm({ ...movementForm, type: event.target.value })}><option>Stock-In</option><option>Stock-Out</option><option>Adjustment</option></select></label>
              <label>{movementForm.type === 'Adjustment' ? 'Quantity change (negative allowed)' : 'Quantity'}<input type="number" step="1" value={movementForm.quantity} onChange={(event) => setMovementForm({ ...movementForm, quantity: event.target.value })} required /></label>
              <label>Reason<input value={movementForm.reason} onChange={(event) => setMovementForm({ ...movementForm, reason: event.target.value })} required maxLength="240" placeholder="e.g. Purchase order, sale, or stock count" /></label>
              <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setMovementTarget(null)}>Cancel</button><button className="primary-button">Save movement</button></div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

function Stat({ icon, color, label, value }) {
  return <article className="stat-card"><div className={`stat-icon ${color}`}>{icon}</div><div><span>{label}</span><strong>{value}</strong></div></article>;
}

function Pagination({ page, pages, setPage }) {
  if (pages <= 1) return null;
  return <div className="pagination"><button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {pages}</span><button disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></div>;
}

function MovementTable({ items }) {
  if (!items.length) return <p className="empty-state">No stock movements recorded yet.</p>;
  return <div className="table-wrap"><table><thead><tr><th>Date</th><th>Product</th><th>Type</th><th>Change</th><th>Balance</th><th>Reason</th><th>Recorded by</th></tr></thead><tbody>{items.map((movement) => <tr key={movement._id}><td>{new Date(movement.createdAt).toLocaleString()}</td><td>{movement.productName}</td><td><span className="status">{movement.type}</span></td><td className={movement.change < 0 ? 'negative-change' : 'positive-change'}>{movement.change > 0 ? '+' : ''}{movement.change}</td><td>{movement.afterQuantity}</td><td>{movement.reason}</td><td>{movement.userName}</td></tr>)}</tbody></table></div>;
}

export default App;
