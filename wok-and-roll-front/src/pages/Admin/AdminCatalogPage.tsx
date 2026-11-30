import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button, ErrorMessage, Input, Loader, Modal, Toast } from '../../components/common';
import { useCountry } from '../../context/CountryContext';
import { categoryName, countryName, productName, useI18n } from '../../i18n';
import {
  createCategory,
  createProduct,
  loadAdminCategories,
  loadAdminProducts,
  savePrice,
  updateProductDetails,
  updateProductVisibility,
  type AdminCategory,
  type AdminProduct,
} from '../../services/adminApi';
import { ApiRequestError, formatPrice, guestErrorMessage } from '../../services/api';

interface Draft {
  price: string;
  inStock: boolean;
}

/** The fields of a dish that the create and edit forms change (API contract §3.15). */
interface DishForm {
  categoryId: string;
  name: string;
  description: string;
  imageUrl: string;
  visible: boolean;
}

interface CategoryForm {
  name: string;
  sortOrder: string;
  visible: boolean;
}

type FormErrors = Partial<Record<'categoryId' | 'name' | 'imageUrl' | 'sortOrder', string>>;

const PRICE = /^\d{1,10}(\.\d{1,2})?$/;
const SORT_ORDER = /^\d{1,3}$/;
const EMPTY_CATEGORY: CategoryForm = { name: '', sortOrder: '', visible: true };

function draftOf(product: AdminProduct): Draft {
  return {
    price: product.price === null ? '' : product.price.toFixed(2),
    inStock: product.inStock ?? true,
  };
}

function emptyDish(categories: AdminCategory[]): DishForm {
  return {
    categoryId: categories[0] ? String(categories[0].id) : '',
    name: '',
    description: '',
    imageUrl: '',
    visible: false,
  };
}

function dishOf(product: AdminProduct): DishForm {
  return {
    categoryId: String(product.categoryId),
    name: product.name,
    description: product.description ?? '',
    imageUrl: product.imageUrl ?? '',
    visible: product.visible,
  };
}

/**
 * Menu admin (#185, API contract §3.15): price, stock and visibility per country, new dishes and
 * categories, and the details of a dish (name, description, category, photo).
 */
export function AdminCatalogPage() {
  const { country: currentCountry, countries } = useCountry();
  const { t } = useI18n();
  const [country, setCountry] = useState(currentCountry);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [toast, setToast] = useState<{ variant: 'success' | 'error' | 'warning'; text: string }>();
  const [newDish, setNewDish] = useState<DishForm>(emptyDish([]));
  const [newDishErrors, setNewDishErrors] = useState<FormErrors>({});
  const [newCategory, setNewCategory] = useState<CategoryForm>(EMPTY_CATEGORY);
  const [newCategoryErrors, setNewCategoryErrors] = useState<FormErrors>({});
  const [creating, setCreating] = useState<'dish' | 'category' | null>(null);
  const [editing, setEditing] = useState<AdminProduct | null>(null);
  const [editForm, setEditForm] = useState<DishForm>(emptyDish([]));
  const [editErrors, setEditErrors] = useState<FormErrors>({});
  const [editSaving, setEditSaving] = useState(false);
  const currency = countries.find(({ code }) => code === country)?.currency ?? '';

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const [result, categoryList] = await Promise.all([
        loadAdminProducts(country),
        loadAdminCategories(),
      ]);
      setProducts(result);
      setCategories(categoryList);
      setNewDish((current) =>
        current.categoryId || !categoryList[0]
          ? current
          : { ...current, categoryId: String(categoryList[0].id) },
      );
      setDrafts(Object.fromEntries(result.map((product) => [product.id, draftOf(product)])));
      setRowErrors({});
    } catch (requestError) {
      setError(guestErrorMessage(requestError, t('admin.loadError')));
    } finally {
      setLoading(false);
    }
  }, [country, t]);

  useEffect(() => {
    void load();
  }, [load]);

  function replace(product: AdminProduct) {
    setProducts((current) => current.map((item) => (item.id === product.id ? product : item)));
    setDrafts((current) => ({ ...current, [product.id]: draftOf(product) }));
  }

  function conflict(requestError: unknown): boolean {
    if (requestError instanceof ApiRequestError && requestError.code === 'VERSION_CONFLICT') {
      setToast({
        variant: 'warning',
        text: t('admin.conflict'),
      });
      void load();
      return true;
    }
    return false;
  }

  /** The same rules as the API, so a wrong form is never sent; the API checks them again. */
  function checkDish(form: DishForm): FormErrors {
    const errors: FormErrors = {};
    if (!form.categoryId) errors.categoryId = t('admin.noCategories');
    const name = form.name.trim();
    if (name.length < 1 || name.length > 100) errors.name = t('admin.nameRequired');
    const image = form.imageUrl.trim();
    if (image && !image.startsWith('/images/')) errors.imageUrl = t('admin.imageFormat');
    return errors;
  }

  /** Field errors from the API (400 VALIDATION_ERROR) next to the right field. */
  function apiErrors(requestError: unknown): FormErrors | null {
    if (!(requestError instanceof ApiRequestError)) return null;
    const { fields } = requestError;
    const errors: FormErrors = {};
    if (fields.categoryId) errors.categoryId = fields.categoryId;
    if (fields.name) errors.name = fields.name;
    if (fields.imageUrl) errors.imageUrl = fields.imageUrl;
    if (fields.sortOrder) errors.sortOrder = fields.sortOrder;
    return Object.keys(errors).length > 0 ? errors : null;
  }

  function focusFirstError(formId: string) {
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`#${formId} [aria-invalid="true"]`)?.focus();
    });
  }

  async function submitDish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = checkDish(newDish);
    setNewDishErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstError('admin-new-dish');
      return;
    }
    setCreating('dish');
    try {
      const created = await createProduct(country, {
        categoryId: Number(newDish.categoryId),
        name: newDish.name.trim(),
        description: newDish.description.trim(),
        imageUrl: newDish.imageUrl.trim(),
        visible: newDish.visible,
      });
      setToast({ variant: 'success', text: t('admin.dishCreated', { name: created.name }) });
      setNewDish(emptyDish(categories));
      await load();
    } catch (requestError) {
      const fieldErrors = apiErrors(requestError);
      if (fieldErrors) {
        setNewDishErrors(fieldErrors);
        focusFirstError('admin-new-dish');
      } else {
        setToast({
          variant: 'error',
          text: guestErrorMessage(requestError, t('admin.createError')),
        });
      }
    } finally {
      setCreating(null);
    }
  }

  async function submitCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors: FormErrors = {};
    const name = newCategory.name.trim();
    if (name.length < 1 || name.length > 100) errors.name = t('admin.nameRequired');
    const sortOrder = newCategory.sortOrder.trim();
    if (sortOrder && !SORT_ORDER.test(sortOrder)) errors.sortOrder = t('admin.sortOrderFormat');
    setNewCategoryErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstError('admin-new-category');
      return;
    }
    setCreating('category');
    try {
      const created = await createCategory({
        name,
        sortOrder: sortOrder ? Number(sortOrder) : undefined,
        visible: newCategory.visible,
      });
      setCategories((current) =>
        [...current, created].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
      );
      setNewDish((current) =>
        current.categoryId ? current : { ...current, categoryId: String(created.id) },
      );
      setNewCategory(EMPTY_CATEGORY);
      setToast({ variant: 'success', text: t('admin.categoryCreated', { name: created.name }) });
    } catch (requestError) {
      const fieldErrors = apiErrors(requestError);
      if (fieldErrors) {
        setNewCategoryErrors(fieldErrors);
        focusFirstError('admin-new-category');
      } else {
        setToast({
          variant: 'error',
          text: guestErrorMessage(requestError, t('admin.createError')),
        });
      }
    } finally {
      setCreating(null);
    }
  }

  function openEdit(product: AdminProduct) {
    setEditing(product);
    setEditForm(dishOf(product));
    setEditErrors({});
  }

  async function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const errors = checkDish(editForm);
    setEditErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstError('admin-edit-dish');
      return;
    }
    setEditSaving(true);
    try {
      const saved = await updateProductDetails(editing, {
        categoryId: Number(editForm.categoryId),
        name: editForm.name.trim(),
        description: editForm.description.trim(),
        imageUrl: editForm.imageUrl.trim(),
      });
      replace({
        ...saved,
        price: editing.price,
        inStock: editing.inStock,
        priceVersion: editing.priceVersion,
      });
      setToast({ variant: 'success', text: t('admin.detailsSaved', { name: saved.name }) });
      setEditing(null);
    } catch (requestError) {
      if (conflict(requestError)) {
        setEditing(null);
      } else {
        const fieldErrors = apiErrors(requestError);
        if (fieldErrors) {
          setEditErrors(fieldErrors);
          focusFirstError('admin-edit-dish');
        } else {
          setToast({
            variant: 'error',
            text: guestErrorMessage(requestError, t('admin.detailsError')),
          });
        }
      }
    } finally {
      setEditSaving(false);
    }
  }

  async function saveRow(product: AdminProduct) {
    const draft = drafts[product.id];
    const priceText = draft.price.trim();
    if (!PRICE.test(priceText)) {
      setRowErrors((current) => ({
        ...current,
        [product.id]: t('admin.priceFormat'),
      }));
      return;
    }
    setRowErrors((current) => ({ ...current, [product.id]: '' }));
    setSavingId(product.id);
    try {
      const saved = await savePrice(product, Number(priceText), draft.inStock);
      replace({
        ...product,
        price: saved.price,
        inStock: saved.inStock,
        priceVersion: saved.version,
      });
      setToast({
        variant: 'success',
        text: t('admin.saved', {
          name: productName(product.name),
          price: formatPrice(saved.price, saved.currency),
          stock: saved.inStock ? t('admin.inStockLower') : t('admin.outOfStockLower'),
        }),
      });
    } catch (requestError) {
      if (!conflict(requestError)) {
        const message =
          requestError instanceof ApiRequestError && requestError.fields.price
            ? requestError.fields.price
            : guestErrorMessage(requestError, t('admin.saveError'));
        setRowErrors((current) => ({ ...current, [product.id]: message }));
      }
    } finally {
      setSavingId(null);
    }
  }

  async function toggleVisible(product: AdminProduct) {
    setSavingId(product.id);
    try {
      const saved = await updateProductVisibility(product, !product.visible);
      replace({
        ...saved,
        price: product.price,
        inStock: product.inStock,
        priceVersion: product.priceVersion,
      });
      setToast({
        variant: 'success',
        text: t(saved.visible ? 'admin.shownNow' : 'admin.hiddenNow', {
          name: productName(product.name),
        }),
      });
    } catch (requestError) {
      if (!conflict(requestError)) {
        setToast({
          variant: 'error',
          text: guestErrorMessage(requestError, t('admin.visibilityError')),
        });
      }
    } finally {
      setSavingId(null);
    }
  }

  function dishFields(
    formId: string,
    form: DishForm,
    errors: FormErrors,
    change: (next: DishForm) => void,
    withVisible: boolean,
  ) {
    const categoryError = errors.categoryId;
    return (
      <>
        <div className="input">
          <label className="input__label" htmlFor={`${formId}-category`}>
            {t('admin.category')}
          </label>
          <select
            id={`${formId}-category`}
            className={`input__control${categoryError ? ' input__control--error' : ''}`}
            value={form.categoryId}
            aria-invalid={Boolean(categoryError) || undefined}
            aria-describedby={categoryError ? `${formId}-category-error` : undefined}
            onChange={(event) => change({ ...form, categoryId: event.target.value })}
          >
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {categoryName(category.name)}
                {category.visible ? '' : ` (${t('admin.hidden')})`}
              </option>
            ))}
          </select>
          {categoryError && (
            <span id={`${formId}-category-error`} className="input__message input__message--error">
              {categoryError}
            </span>
          )}
        </div>
        <Input
          id={`${formId}-name`}
          label={t('admin.name')}
          value={form.name}
          maxLength={100}
          autoComplete="off"
          error={errors.name}
          onChange={(event) => change({ ...form, name: event.target.value })}
        />
        <Input
          id={`${formId}-description`}
          label={t('admin.dishDescription')}
          value={form.description}
          maxLength={1000}
          autoComplete="off"
          onChange={(event) => change({ ...form, description: event.target.value })}
        />
        <Input
          id={`${formId}-image`}
          label={t('admin.image')}
          value={form.imageUrl}
          placeholder="/images/"
          autoComplete="off"
          hint={t('admin.imageHint')}
          error={errors.imageUrl}
          onChange={(event) => change({ ...form, imageUrl: event.target.value })}
        />
        {withVisible && (
          <label className="checkbox admin-form__check">
            <input
              type="checkbox"
              checked={form.visible}
              onChange={(event) => change({ ...form, visible: event.target.checked })}
            />
            <span>{t('admin.showOnMenu')}</span>
          </label>
        )}
      </>
    );
  }

  return (
    <section className="admin-page" aria-labelledby="admin-title">
      <p className="eyebrow">{t('admin.eyebrow')}</p>
      <h1 id="admin-title">{t('admin.title')}</h1>
      <p className="page-description">{t('admin.description')}</p>

      <div className="report-filters admin-filters">
        <div className="input">
          <label className="input__label" htmlFor="admin-country">
            {t('admin.country')}
          </label>
          <select
            id="admin-country"
            className="input__control"
            value={country}
            onChange={(event) => setCountry(event.target.value)}
          >
            {countries.map((item) => (
              <option key={item.code} value={item.code}>
                {countryName(item.code, item.name)} ({item.currency})
              </option>
            ))}
          </select>
        </div>
      </div>

      {toast && (
        <Toast
          className="report-toast"
          variant={toast.variant}
          onDismiss={() => setToast(undefined)}
        >
          {toast.text}
        </Toast>
      )}

      {!loading && !error && (
        <div className="admin-create">
          <details className="admin-create__panel">
            <summary>{t('admin.newDish')}</summary>
            <form id="admin-new-dish" className="admin-form" noValidate onSubmit={submitDish}>
              {dishFields('admin-new-dish', newDish, newDishErrors, setNewDish, true)}
              <div className="admin-form__actions">
                <Button
                  type="submit"
                  loading={creating === 'dish'}
                  disabled={creating !== null || categories.length === 0}
                >
                  {t('admin.createDish')}
                </Button>
              </div>
            </form>
          </details>
          <details className="admin-create__panel">
            <summary>{t('admin.newCategory')}</summary>
            <form
              id="admin-new-category"
              className="admin-form"
              noValidate
              onSubmit={submitCategory}
            >
              <Input
                id="admin-new-category-name"
                label={t('admin.name')}
                value={newCategory.name}
                maxLength={100}
                autoComplete="off"
                error={newCategoryErrors.name}
                onChange={(event) => setNewCategory({ ...newCategory, name: event.target.value })}
              />
              <Input
                id="admin-new-category-order"
                label={t('admin.sortOrder')}
                value={newCategory.sortOrder}
                inputMode="numeric"
                hint={t('admin.sortOrderHint')}
                error={newCategoryErrors.sortOrder}
                onChange={(event) =>
                  setNewCategory({ ...newCategory, sortOrder: event.target.value })
                }
              />
              <label className="checkbox admin-form__check">
                <input
                  type="checkbox"
                  checked={newCategory.visible}
                  onChange={(event) =>
                    setNewCategory({ ...newCategory, visible: event.target.checked })
                  }
                />
                <span>{t('admin.showOnMenu')}</span>
              </label>
              <div className="admin-form__actions">
                <Button
                  type="submit"
                  loading={creating === 'category'}
                  disabled={creating !== null}
                >
                  {t('admin.createCategory')}
                </Button>
              </div>
            </form>
          </details>
        </div>
      )}

      {loading && <Loader label={t('admin.loading')} />}
      {error && (
        <div className="page-error">
          <ErrorMessage title={t('admin.notLoaded')}>{error}</ErrorMessage>
          <Button variant="outline" onClick={() => void load()}>
            {t('common.retry')}
          </Button>
        </div>
      )}

      {!loading && !error && (
        <div
          className="table-scroll"
          role="region"
          aria-labelledby="admin-table-caption"
          tabIndex={0}
        >
          <table className="data-table admin-table">
            <caption id="admin-table-caption">
              {t('admin.caption', { country: countryName(country) })}
            </caption>
            <thead>
              <tr>
                <th scope="col">{t('admin.dish')}</th>
                <th scope="col">{t('admin.onMenu')}</th>
                <th scope="col">{t('admin.price', { currency })}</th>
                <th scope="col">{t('admin.inStock')}</th>
                <th scope="col">
                  <span className="sr-only">{t('common.save')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => {
                const draft = drafts[product.id] ?? draftOf(product);
                const rowError = rowErrors[product.id];
                const priceId = `price-${product.id}`;
                const busy = savingId === product.id;
                return (
                  <tr key={product.id} className={product.visible ? undefined : 'is-hidden'}>
                    <th scope="row">
                      <span className="admin-table__name">{productName(product.name)}</span>
                      <span className="admin-table__meta">
                        {categoryName(product.categoryName)}
                        {product.price === null ? ` · ${t('admin.notSold')}` : ''}
                      </span>
                    </th>
                    <td>
                      <label className="switch">
                        <input
                          type="checkbox"
                          role="switch"
                          checked={product.visible}
                          disabled={busy}
                          onChange={() => void toggleVisible(product)}
                        />
                        <span>{product.visible ? t('admin.shown') : t('admin.hidden')}</span>
                        <span className="sr-only">
                          {' '}
                          — {t('admin.visibleFor', { name: productName(product.name) })}
                        </span>
                      </label>
                    </td>
                    <td>
                      <label className="sr-only" htmlFor={priceId}>
                        {t('admin.priceFor', { name: productName(product.name), currency })}
                      </label>
                      <input
                        id={priceId}
                        className={`input__control admin-table__price${rowError ? ' input__control--error' : ''}`}
                        inputMode="decimal"
                        value={draft.price}
                        placeholder="0.00"
                        aria-invalid={Boolean(rowError) || undefined}
                        aria-describedby={rowError ? `${priceId}-error` : undefined}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [product.id]: { ...draft, price: event.target.value },
                          }))
                        }
                      />
                      {rowError && (
                        <span
                          id={`${priceId}-error`}
                          className="input__message input__message--error"
                        >
                          {rowError}
                        </span>
                      )}
                    </td>
                    <td>
                      <label className="checkbox">
                        <input
                          type="checkbox"
                          checked={draft.inStock}
                          onChange={(event) =>
                            setDrafts((current) => ({
                              ...current,
                              [product.id]: { ...draft, inStock: event.target.checked },
                            }))
                          }
                        />
                        <span>{draft.inStock ? t('common.yes') : t('common.no')}</span>
                        <span className="sr-only">
                          {' '}
                          — {t('admin.inStockFor', { name: productName(product.name) })}
                        </span>
                      </label>
                    </td>
                    <td>
                      <div className="admin-table__actions">
                        <Button
                          size="small"
                          variant="outline"
                          loading={busy}
                          disabled={busy}
                          onClick={() => void saveRow(product)}
                        >
                          {t('common.save')}
                          <span className="sr-only"> {productName(product.name)}</span>
                        </Button>
                        <Button
                          size="small"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => openEdit(product)}
                        >
                          {t('admin.edit')}
                          <span className="sr-only"> {productName(product.name)}</span>
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={editing !== null}
        title={editing ? t('admin.editTitle', { name: productName(editing.name) }) : ''}
        onClose={() => setEditing(null)}
        footer={null}
      >
        <form
          id="admin-edit-dish"
          className="admin-form admin-form--modal"
          noValidate
          onSubmit={submitEdit}
        >
          {dishFields('admin-edit-dish', editForm, editErrors, setEditForm, false)}
          <div className="admin-form__actions">
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
              {t('admin.cancel')}
            </Button>
            <Button type="submit" loading={editSaving} disabled={editSaving}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
