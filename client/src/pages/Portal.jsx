import { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Badge, Button, Modal, PageLoading, EmptyState } from '../components/ui.jsx';
import { publicApi, assetUrl, isValidUrl } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useAuth } from '../auth.jsx';
import { money, num, label as fmtLabel } from '../format.js';
import AnimatedCounter from '../components/AnimatedCounter.jsx';
import LeafletMap from '../components/LeafletMap.jsx';
import TestimonialsSection from '../components/TestimonialsSection.jsx';
import LocaleSelector from '../components/LocaleSelector.jsx';
import { useI18n } from '../i18n/I18nContext.jsx';
import { useCurrency } from '../context/CurrencyContext.jsx';
import SEO from '../components/SEO.jsx';

const HERO_BRANDS_LIST = [
  { id: 'b1', name: 'Pearlfisher.', type: 'text' },
  { id: 'b2', name: 'umbraco', type: 'text' },
  { id: 'b3', name: 'Pearlfisher.', type: 'text' },
  { id: 'b4', name: 'Planday', type: 'icon_text' },
  { id: 'b5', name: 'Brightpearl', type: 'text' },
  { id: 'b6', name: 'Pearlfisher.', type: 'text' },
];

const TYPES = ['house', 'apartment', 'villa', 'land', 'office', 'commercial', 'warehouse'];

const DEFAULT_LOCATIONS = [
  'Bole, Addis Ababa',
  'Kazanchis, Addis Ababa',
  'Old Airport, Addis Ababa',
  'Sarbet, Addis Ababa',
  'CMC, Addis Ababa',
  'Downtown',
  'Midtown',
  'Century City, CA',
  'Hillcrest',
];

export default function Portal() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth() || {};
  const { t } = useI18n();
  const { activeMeta } = useCurrency();

  const [properties, setProperties] = useState(null);
  const [featuredList, setFeaturedList] = useState([]);
  const [agents, setAgents] = useState([]);
  const [locationOptions, setLocationOptions] = useState([]);
  const [config, setConfig] = useState(null);
  const [statsData, setStatsData] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef(null);

  // Hero search bar custom dropdown states & refs
  const [locDropdownOpen, setLocDropdownOpen] = useState(false);
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const [budgetDropdownOpen, setBudgetDropdownOpen] = useState(false);
  const locDropdownRef = useRef(null);
  const typeDropdownRef = useRef(null);
  const budgetDropdownRef = useRef(null);
  const locInputRef = useRef(null);

  // Hover grace timers to allow seamless dropdown interaction
  const locTimerRef = useRef(null);
  const typeTimerRef = useRef(null);
  const budgetTimerRef = useRef(null);
  const moreMenuTimerRef = useRef(null);

  const handleLocMouseEnter = () => {
    if (locTimerRef.current) clearTimeout(locTimerRef.current);
    if (typeTimerRef.current) clearTimeout(typeTimerRef.current);
    if (budgetTimerRef.current) clearTimeout(budgetTimerRef.current);
    setLocDropdownOpen(true);
    setTypeDropdownOpen(false);
    setBudgetDropdownOpen(false);
  };

  const handleLocMouseLeave = () => {
    if (document.activeElement === locInputRef.current) return;
    locTimerRef.current = setTimeout(() => {
      setLocDropdownOpen(false);
    }, 200);
  };

  const handleTypeMouseEnter = () => {
    if (locTimerRef.current) clearTimeout(locTimerRef.current);
    if (typeTimerRef.current) clearTimeout(typeTimerRef.current);
    if (budgetTimerRef.current) clearTimeout(budgetTimerRef.current);
    setTypeDropdownOpen(true);
    setLocDropdownOpen(false);
    setBudgetDropdownOpen(false);
  };

  const handleTypeMouseLeave = () => {
    typeTimerRef.current = setTimeout(() => {
      setTypeDropdownOpen(false);
    }, 200);
  };

  const handleBudgetMouseEnter = () => {
    if (locTimerRef.current) clearTimeout(locTimerRef.current);
    if (typeTimerRef.current) clearTimeout(typeTimerRef.current);
    if (budgetTimerRef.current) clearTimeout(budgetTimerRef.current);
    setBudgetDropdownOpen(true);
    setLocDropdownOpen(false);
    setTypeDropdownOpen(false);
  };

  const handleBudgetMouseLeave = () => {
    budgetTimerRef.current = setTimeout(() => {
      setBudgetDropdownOpen(false);
    }, 200);
  };

  const handleMoreMouseEnter = () => {
    if (moreMenuTimerRef.current) clearTimeout(moreMenuTimerRef.current);
    setMoreMenuOpen(true);
  };

  const handleMoreMouseLeave = () => {
    moreMenuTimerRef.current = setTimeout(() => {
      setMoreMenuOpen(false);
    }, 200);
  };

  const getSafeLogo = (preferredUrl, fallbackUrl) => {
    if (preferredUrl && isValidUrl(preferredUrl)) return assetUrl(preferredUrl);
    if (fallbackUrl && isValidUrl(fallbackUrl)) return assetUrl(fallbackUrl);
    return '/logo.webp';
  };

  useEffect(() => {
    function handleClickOutside(e) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
        setMoreMenuOpen(false);
      }
      if (locDropdownRef.current && !locDropdownRef.current.contains(e.target)) {
        setLocDropdownOpen(false);
      }
      if (typeDropdownRef.current && !typeDropdownRef.current.contains(e.target)) {
        setTypeDropdownOpen(false);
      }
      if (budgetDropdownRef.current && !budgetDropdownRef.current.contains(e.target)) {
        setBudgetDropdownOpen(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setMoreMenuOpen(false);
        setLocDropdownOpen(false);
        setTypeDropdownOpen(false);
        setBudgetDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      if (locTimerRef.current) clearTimeout(locTimerRef.current);
      if (typeTimerRef.current) clearTimeout(typeTimerRef.current);
      if (budgetTimerRef.current) clearTimeout(budgetTimerRef.current);
      if (moreMenuTimerRef.current) clearTimeout(moreMenuTimerRef.current);
    };
  }, []);

  const handleContactClick = (e) => {
    if (e) e.preventDefault();
    setMobileMenuOpen(false);
    const el = document.getElementById('contact');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      setInquiryModalProp({ title: 'General Inquiries', ref_code: 'GENERAL' });
    }
  };

  const getNavLabel = useCallback((link) => {
    const href = (link?.href || '').toLowerCase();
    if (href === '/' || href === '') return t('nav.home', {}, link?.label || 'Home');
    if (href.includes('propert')) return t('nav.properties', {}, link?.label || 'Properties');
    if (href.includes('develop')) return t('nav.developments', {}, link?.label || 'Developments');
    if (href.includes('car') || href.includes('vehicle')) return t('nav.cars', {}, link?.label || 'Cars');
    if (href.includes('service')) return t('nav.services', {}, link?.label || 'Services');
    if (href.includes('about')) return t('nav.about', {}, link?.label || 'About Us');
    if (href.includes('testim')) return t('nav.testimonials', {}, link?.label || 'Testimonials');
    if (href.includes('contact')) return t('nav.contact', {}, link?.label || 'Contact Us');
    return link?.label;
  }, [t]);

  // Filters
  const [listingType, setListingType] = useState('sale'); // 'sale' | 'rent' | 'sell'
  const [selectedType, setSelectedType] = useState('');
  const [q, setQ] = useState('');
  const [priceRange, setPriceRange] = useState('');
  const [bedrooms, setBedrooms] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState('created_at');

  // Hero search bar dropdown options & data
  const availableLocations = useMemo(() => {
    const set = new Set();
    (locationOptions || []).forEach((loc) => {
      if (typeof loc === 'string' && loc.trim()) set.add(loc.trim());
      else if (loc && loc.city) set.add(loc.city);
    });
    DEFAULT_LOCATIONS.forEach((loc) => set.add(loc));
    return Array.from(set);
  }, [locationOptions]);

  const filteredLocations = useMemo(() => {
    if (!q.trim()) return availableLocations;
    return availableLocations.filter((loc) =>
      loc.toLowerCase().includes(q.trim().toLowerCase())
    );
  }, [availableLocations, q]);

  const PROPERTY_TYPE_OPTIONS = useMemo(() => [
    { value: '', label: t('portal.all_types', {}, 'All Types'), desc: 'Browse all property types', icon: 'grid' },
    { value: 'apartment', label: t('property.apartment', {}, 'Apartment'), desc: 'Flats & condominiums', icon: 'building' },
    { value: 'house', label: t('property.house', {}, 'Residential House'), desc: 'Single & family homes', icon: 'home' },
    { value: 'villa', label: t('property.villa', {}, 'Luxury Villa'), desc: 'High-end villas & estates', icon: 'sparkles' },
    { value: 'commercial', label: t('property.commercial', {}, 'Commercial Space'), desc: 'Offices, retail & commercial', icon: 'briefcase' },
    { value: 'land', label: t('property.land', {}, 'Land & Plot'), desc: 'Development plots & acreage', icon: 'map' },
  ], [t]);

  const currentTypeObj = PROPERTY_TYPE_OPTIONS.find((opt) => opt.value === selectedType) || PROPERTY_TYPE_OPTIONS[0];

  const currencySymbol = activeMeta?.symbol || '€';
  const BUDGET_OPTIONS = useMemo(() => [
    { value: '', label: t('portal.any_budget', {}, 'Any Budget'), desc: 'No budget limit' },
    {
      value: '150-200',
      label: listingType === 'rent'
        ? `${currencySymbol}150.00 - ${currencySymbol}200.00 /mo`
        : `${currencySymbol}150,000 - ${currencySymbol}200,000`,
      desc: listingType === 'rent' ? 'Affordable monthly rent' : 'Budget-friendly homes',
    },
    {
      value: '200-500',
      label: listingType === 'rent'
        ? `${currencySymbol}200.00 - ${currencySymbol}500.00 /mo`
        : `${currencySymbol}200,000 - ${currencySymbol}500,000`,
      desc: listingType === 'rent' ? 'Mid-range monthly rent' : 'Mid-tier properties',
    },
    {
      value: '500-1000',
      label: listingType === 'rent'
        ? `${currencySymbol}500.00 - ${currencySymbol}1,000.00 /mo`
        : `${currencySymbol}500,000 - ${currencySymbol}1,000,000`,
      desc: listingType === 'rent' ? 'Premium rental apartments' : 'High-end residences',
    },
    {
      value: '1000+',
      label: listingType === 'rent'
        ? `${currencySymbol}1,000.00+ /mo`
        : `${currencySymbol}1,000,000+`,
      desc: listingType === 'rent' ? 'Luxury penthouse & villa rent' : 'Ultra-luxury estates',
    },
  ], [t, listingType, currencySymbol]);

  const currentBudgetObj = BUDGET_OPTIONS.find((opt) => opt.value === priceRange) || BUDGET_OPTIONS[0];

  // Team carousel pagination & auto-scroll (maximum 3 persons per slide)
  const [teamPage, setTeamPage] = useState(0);
  const [isTeamHovered, setIsTeamHovered] = useState(false);

  // Modals & Selected Property
  const [selectedProp, setSelectedProp] = useState(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [inquiryModalProp, setInquiryModalProp] = useState(null);
  const [inquiryForm, setInquiryForm] = useState({ name: '', phone: '', email: '', message: '' });
  const [submittingInquiry, setSubmittingInquiry] = useState(false);
  const [legalModal, setLegalModal] = useState(null); // 'privacy' | 'terms' | 'fair_housing' | null

  const handleFilterPropertyType = (type) => {
    setSelectedType(type);
    const el = document.getElementById('properties');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.location.href = '#properties';
    }
  };

  // Development Projects State
  const [publicProjects, setPublicProjects] = useState([]);
  const [projectFilterStatus, setProjectFilterStatus] = useState('all');
  const [selectedPublicProject, setSelectedPublicProject] = useState(null);
  const [projectDetailData, setProjectDetailData] = useState(null);
  const [loadingProjectDetail, setLoadingProjectDetail] = useState(false);
  const [projectInquiryForm, setProjectInquiryForm] = useState({ name: '', email: '', phone: '', message: '', unit_id: '' });
  const [submittingProjectInquiry, setSubmittingProjectInquiry] = useState(false);
  const [projectModalTab, setProjectModalTab] = useState('units');

  // Pagination: maximum 3 properties per page for ultra-fast loading
  const PAGE_SIZE = 3;
  const [page, setPage] = useState(1);
  const [totalProperties, setTotalProperties] = useState(0);

  // Helper for pagination pills with ellipses
  const getVisiblePageNumbers = (currentPage, maxPages) => {
    if (maxPages <= 5) {
      return Array.from({ length: maxPages }, (_, i) => i + 1);
    }
    if (currentPage <= 3) {
      return [1, 2, 3, 4, '...', maxPages];
    }
    if (currentPage >= maxPages - 2) {
      return [1, '...', maxPages - 3, maxPages - 2, maxPages - 1, maxPages];
    }
    return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', maxPages];
  };

  // Featured Properties pagination (3 per page)
  const FEATURED_PAGE_SIZE = 3;
  const [featuredPage, setFeaturedPage] = useState(1);
  const totalFeaturedPages = Math.max(1, Math.ceil((featuredList?.length || 0) / FEATURED_PAGE_SIZE));
  const paginatedFeatured = useMemo(() => {
    if (!featuredList || featuredList.length === 0) return [];
    const start = (featuredPage - 1) * FEATURED_PAGE_SIZE;
    return featuredList.slice(start, start + FEATURED_PAGE_SIZE);
  }, [featuredList, featuredPage]);

  const handleFeaturedPageChange = (newPage) => {
    if (newPage === featuredPage || newPage < 1 || newPage > totalFeaturedPages) return;
    setFeaturedPage(newPage);
    document.getElementById('featured')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    if (featuredPage > totalFeaturedPages && totalFeaturedPages > 0) {
      setFeaturedPage(1);
    }
  }, [totalFeaturedPages, featuredPage]);

  // Development Projects pagination (3 per page)
  const PROJECT_PAGE_SIZE = 3;
  const [projectPage, setProjectPage] = useState(1);

  const filteredProjects = useMemo(() => {
    return (publicProjects || []).filter(
      (p) => projectFilterStatus === 'all' || p.status === projectFilterStatus
    );
  }, [publicProjects, projectFilterStatus]);

  const totalProjectPages = Math.max(1, Math.ceil(filteredProjects.length / PROJECT_PAGE_SIZE));

  const paginatedProjects = useMemo(() => {
    const start = (projectPage - 1) * PROJECT_PAGE_SIZE;
    return filteredProjects.slice(start, start + PROJECT_PAGE_SIZE);
  }, [filteredProjects, projectPage]);

  const handleProjectPageChange = (newPage) => {
    if (newPage === projectPage || newPage < 1 || newPage > totalProjectPages) return;
    setProjectPage(newPage);
    document.getElementById('developments')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    setProjectPage(1);
  }, [projectFilterStatus]);

  // Services Horizontal Scrolling
  const servicesScrollRef = useRef(null);
  const [canScrollServicesLeft, setCanScrollServicesLeft] = useState(false);
  const [canScrollServicesRight, setCanScrollServicesRight] = useState(true);

  const updateServicesScrollState = useCallback(() => {
    const el = servicesScrollRef.current;
    if (!el) return;
    setCanScrollServicesLeft(el.scrollLeft > 8);
    setCanScrollServicesRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 8);
  }, []);

  const scrollServices = (direction) => {
    const el = servicesScrollRef.current;
    if (!el) return;
    const scrollAmount = 330;
    el.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth',
    });
  };

  useEffect(() => {
    updateServicesScrollState();
    window.addEventListener('resize', updateServicesScrollState);
    return () => window.removeEventListener('resize', updateServicesScrollState);
  }, [updateServicesScrollState, config]);

  // Maximum 3 persons displayed per page in Team section
  const TEAM_PAGE_SIZE = 3;
  const teamPages = useMemo(() => {
    if (!agents || agents.length === 0) return [];
    const chunks = [];
    for (let i = 0; i < agents.length; i += TEAM_PAGE_SIZE) {
      chunks.push(agents.slice(i, i + TEAM_PAGE_SIZE));
    }
    return chunks;
  }, [agents]);

  // Auto-scrolling looping effect for team section
  useEffect(() => {
    if (teamPages.length <= 1 || isTeamHovered) return;
    const interval = setInterval(() => {
      setTeamPage((prev) => (prev + 1) % teamPages.length);
    }, 4000);
    return () => clearInterval(interval);
  }, [teamPages.length, isTeamHovered]);

  // Load properties (paginated)
  const loadProperties = async (targetPage = page, overrides = {}) => {
    try {
      const activeListing = overrides.listingType !== undefined ? overrides.listingType : listingType;
      const activeType = overrides.selectedType !== undefined ? overrides.selectedType : selectedType;
      const activeQ = overrides.q !== undefined ? overrides.q : q;
      const activeRange = overrides.priceRange !== undefined ? overrides.priceRange : priceRange;
      const activeMin = overrides.minPrice !== undefined ? overrides.minPrice : minPrice;
      const activeMax = overrides.maxPrice !== undefined ? overrides.maxPrice : maxPrice;
      const activeBeds = overrides.bedrooms !== undefined ? overrides.bedrooms : bedrooms;
      const activeSort = overrides.sort !== undefined ? overrides.sort : sort;

      const params = new URLSearchParams();
      // 'sale' for buy/sell comparables, 'rent' for rent
      if (activeListing === 'rent') {
        params.append('listing_type', 'rent');
      } else if (activeListing === 'sale' || activeListing === 'sell') {
        params.append('listing_type', 'sale');
      }

      if (activeType) params.append('type', activeType);
      if (activeQ && activeQ.trim()) params.append('q', activeQ.trim());
      if (activeBeds) params.append('bedrooms', activeBeds);
      if (activeSort) params.append('sort', activeSort);

      // Map selected price range
      let effMin = activeMin;
      let effMax = activeMax;
      if (activeRange === '150-200') {
        effMin = activeListing === 'rent' ? '150' : '150000';
        effMax = activeListing === 'rent' ? '200' : '200000';
      } else if (activeRange === '200-500') {
        effMin = activeListing === 'rent' ? '200' : '200000';
        effMax = activeListing === 'rent' ? '500' : '500000';
      } else if (activeRange === '500-1000') {
        effMin = activeListing === 'rent' ? '500' : '500000';
        effMax = activeListing === 'rent' ? '1000' : '1000000';
      } else if (activeRange === '1000+') {
        effMin = activeListing === 'rent' ? '1000' : '1000000';
      }

      if (effMin) params.append('min_price', effMin);
      if (effMax) params.append('max_price', effMax);
      params.append('limit', PAGE_SIZE);
      params.append('offset', (targetPage - 1) * PAGE_SIZE);

      const res = await publicApi.get(`/properties?${params.toString()}`);
      setProperties(res.items || []);
      setTotalProperties(res.total ?? (res.items?.length || 0));
    } catch {
      setProperties([]);
      setTotalProperties(0);
    }
  };

  // When search filters change, reset back to page 1
  useEffect(() => {
    setPage(1);
    loadProperties(1);
  }, [listingType, selectedType, priceRange, bedrooms, minPrice, maxPrice, sort]);

  const totalPages = Math.max(1, Math.ceil(totalProperties / PAGE_SIZE));

  const handlePageChange = (newPage) => {
    if (newPage < 1 || newPage > totalPages || newPage === page) return;
    setPage(newPage);
    loadProperties(newPage);
    const el = document.getElementById('properties');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const getVisiblePages = () => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (page <= 4) {
      return [1, 2, 3, 4, 5, '...', totalPages];
    }
    if (page >= totalPages - 3) {
      return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, '...', page - 1, page, page + 1, '...', totalPages];
  };

  // Handle complete reset of search filters
  const handleResetFilters = () => {
    setListingType('');
    setSelectedType('');
    setPriceRange('');
    setQ('');
    setMinPrice('');
    setMaxPrice('');
    setBedrooms('');
    setPage(1);
    loadProperties(1, {
      listingType: '',
      selectedType: '',
      priceRange: '',
      q: '',
      minPrice: '',
      maxPrice: '',
      bedrooms: '',
    });
  };

  useEffect(() => {
    publicApi.get('/config').then(setConfig).catch(() => {});
    publicApi.get('/featured').then((r) => setFeaturedList(r.items || [])).catch(() => {});
    publicApi.get('/agents').then((r) => setAgents(r.items || [])).catch(() => {});
    publicApi.get('/stats').then(setStatsData).catch(() => {});
    publicApi.get('/projects').then((r) => setPublicProjects(r.items || [])).catch(() => {});
    publicApi.get('/locations').then((r) => setLocationOptions(r.items || [])).catch(() => {});
  }, []);

  const openPublicProjectDetails = async (proj) => {
    try {
      setSelectedPublicProject(proj);
      setLoadingProjectDetail(true);
      const res = await publicApi.get(`/projects/${proj.slug || proj.id}`);
      setProjectDetailData(res);
      setProjectInquiryForm({ name: '', email: '', phone: '', message: '', unit_id: '' });
    } catch (err) {
      console.error('Failed to load project details:', err);
    } finally {
      setLoadingProjectDetail(false);
    }
  };

  const handleProjectInquirySubmit = async (e) => {
    e.preventDefault();
    try {
      setSubmittingProjectInquiry(true);
      await publicApi.post(`/projects/${selectedPublicProject.id}/inquire`, {
        ...projectInquiryForm,
        interested_unit_id: projectInquiryForm.unit_id || null
      });
      toast.success('Inquiry submitted successfully! Our development advisor will contact you.');
      setProjectInquiryForm({ name: '', email: '', phone: '', message: '', unit_id: '' });
    } catch (err) {
      toast.error(err.message || 'Failed to submit inquiry');
    } finally {
      setSubmittingProjectInquiry(false);
    }
  };

  const agencyLocation = useMemo(() => {
    return (
      config?.agency_location ||
      config?.agencyLocation || {
        name: 'propertee Agency Location',
        address: '1 Market Street, Downtown',
        latitude: 38.9072,
        longitude: -77.0369,
        phone: '+1 (202) 555-0100',
        email: 'contact@propertee.com',
        hours: 'Mon – Sat: 8:30 AM – 6:00 PM',
        show_map: true,
      }
    );
  }, [config]);

  const socialLinks = useMemo(() => {
    const raw = config?.social;
    if (!raw) {
      return [
        { platform: 'facebook', name: 'Facebook', url: 'https://facebook.com/propertee' },
        { platform: 'linkedin', name: 'LinkedIn', url: 'https://linkedin.com/company/propertee' },
        { platform: 'tiktok', name: 'TikTok', url: 'https://tiktok.com/@propertee' },
        { platform: 'instagram', name: 'Instagram', url: 'https://instagram.com/propertee' },
        { platform: 'telegram', name: 'Telegram', url: 'https://t.me/propertee' },
        { platform: 'youtube', name: 'YouTube', url: 'https://youtube.com/@propertee' },
      ];
    }
    let list = [];
    if (Array.isArray(raw)) {
      list = raw;
    } else if (typeof raw === 'object') {
      const vals = Object.values(raw);
      if (vals.length > 0 && typeof vals[0] === 'object' && vals[0] !== null && 'platform' in vals[0]) {
        list = vals;
      } else {
        list = Object.entries(raw).map(([k, v]) => {
          if (typeof v === 'string') {
            return { platform: k, name: k.charAt(0).toUpperCase() + k.slice(1), url: v, visible: true };
          }
          return {
            platform: v?.platform || k,
            name: v?.name || (k.charAt(0).toUpperCase() + k.slice(1)),
            url: typeof v?.url === 'string' ? v.url : '',
            visible: v?.visible !== false,
          };
        });
      }
    }
    return list.filter((s) => s && s.visible !== false && typeof s.url === 'string' && s.url.trim().length > 0);
  }, [config?.social]);


  const openPropertyDetails = async (p) => {
    try {
      const full = await publicApi.get(`/properties/${p.id}`);
      setSelectedProp(full);
      setActivePhotoIdx(0);
    } catch {
      setSelectedProp(p);
      setActivePhotoIdx(0);
    }
  };

  const handleInquirySubmit = async (e) => {
    e.preventDefault();
    if (!inquiryForm.name.trim() || (!inquiryForm.phone && !inquiryForm.email)) {
      return toast.error('Please provide your name and a phone number or email address');
    }

    setSubmittingInquiry(true);
    try {
      const res = await publicApi.post('/inquiries', {
        name: inquiryForm.name,
        phone: inquiryForm.phone,
        email: inquiryForm.email,
        message: inquiryForm.message,
        property_id: inquiryModalProp?.id || null,
        intent: inquiryModalProp?.listing_type || listingType || 'buy',
      });

      toast.success(res.message || 'Inquiry submitted successfully!');
      setInquiryModalProp(null);
      setInquiryForm({ name: '', phone: '', email: '', message: '' });
    } catch (err) {
      toast.error(err.message || 'Could not submit inquiry');
    } finally {
      setSubmittingInquiry(false);
    }
  };

  const handleHeroSearch = (e) => {
    if (e) e.preventDefault();
    if (listingType === 'sell') {
      setInquiryModalProp({
        title: 'Sell Your Property — Request Valuation',
        ref_code: 'SELL_VALUATION',
        listing_type: 'sale',
      });
      setInquiryForm((prev) => ({
        ...prev,
        message: `I would like to sell my property${q ? ` located at ${q}` : ''}${selectedType ? ` (${selectedType})` : ''}. Please contact me regarding market valuation.`,
      }));
      toast.info('Enter your contact info below for a complimentary property valuation!');
      return;
    }
    setPage(1);
    loadProperties(1);
    const el = document.getElementById('properties');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const heroReviews = statsData?.hero_stats?.reviews ?? 9;
  const heroProjects = statsData?.hero_stats?.projects ?? 129;
  const heroRating = statsData?.hero_stats?.positive_rating ?? 98;
  const heroBrands = statsData?.hero_stats?.brands ?? 30;

  return (
    <div style={{ background: '#f8f7fc', minHeight: '100vh', color: 'var(--ink)', fontFamily: "'Manrope', system-ui, sans-serif" }}>
      <SEO
        title="Find & Sell Premium Properties, Luxury Villas & Apartments"
        description="Discover luxury villas, modern apartments, commercial properties, and verified development projects on the propertee real estate portal."
      />
      {/* ── Public Navbar ────────────────────────────────────────── */}
      <header className="portal-header">
        <div className="portal-header-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexShrink: 0, minWidth: 'max-content' }}>
            <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 11, textDecoration: 'none', whiteSpace: 'nowrap', flexShrink: 0 }}>
              <img
                src={getSafeLogo(config?.nav?.logo_url, config?.branding?.logoUrl)}
                alt={config?.nav?.brand_text || (config?.company_name || "propertee")}
                width="38"
                height="38"
                decoding="async"
                onError={(e) => { e.currentTarget.src = '/logo.png'; }}
                style={{ height: 38, width: 38, objectFit: 'contain', flexShrink: 0 }}
              />
              <span style={{ fontWeight: 800, fontSize: 18.5, color: '#1e1b2e', letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>
                {config?.nav?.brand_text || (config?.company_name || "propertee")}
              </span>
            </a>
          </div>

          {/* Desktop Navigation Links */}
          <nav
            className="portal-desktop-nav"
            style={{
              marginLeft: 'clamp(28px, 3.5vw, 48px)',
              gap: 'clamp(12px, 1.4vw, 22px)',
            }}
          >
            {config?.nav?.nav_links && Array.isArray(config.nav.nav_links) && config.nav.nav_links.length > 0 ? (
              <>
                {config.nav.nav_links
                  .filter((link) => {
                    const href = (link.href || '').toLowerCase();
                    const label = (link.label || '').toLowerCase();
                    return !href.includes('contact') && !href.includes('agenc') && !label.includes('agenc');
                  })
                  .map((link, idx) => (
                    <a
                      key={link.href || idx}
                      href={link.href}
                      className="portal-nav-link"
                      style={{ whiteSpace: 'nowrap' }}
                    >
                      {getNavLabel(link)}
                    </a>
                  ))}
                {config?.cars_enabled && !config.nav.nav_links.some((l) => (l.href || '').toLowerCase().includes('car')) && (
                  <a
                    href="/cars"
                    className="portal-nav-link"
                    style={{
                      whiteSpace: 'nowrap',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      color: '#ea580c',
                      fontWeight: 700,
                    }}
                  >
                    <Icon name="car" size={14} />
                    {t('nav.cars', {}, 'Cars')}
                  </a>
                )}
              </>
            ) : (
              <>
                <a
                  href="/"
                  className="portal-nav-link"
                  style={{ whiteSpace: 'nowrap' }}
                >
                  {t('nav.home', {}, 'Home')}
                </a>
                <a href="#properties" className="portal-nav-link" style={{ whiteSpace: 'nowrap' }}>
                  {t('nav.properties', {}, 'Properties')}
                </a>
                <a href="#developments" className="portal-nav-link" style={{ whiteSpace: 'nowrap' }}>
                  {t('nav.developments', {}, 'Developments')}
                </a>
                {config?.cars_enabled && (
                  <a
                    href="/cars"
                    className="portal-nav-link"
                    style={{
                      whiteSpace: 'nowrap',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      color: '#ea580c',
                      fontWeight: 700,
                    }}
                  >
                    <Icon name="car" size={14} />
                    {t('nav.cars', {}, 'Cars')}
                  </a>
                )}

                {/* Dropdown for common secondary sections */}
                <div
                  ref={moreMenuRef}
                  onMouseEnter={handleMoreMouseEnter}
                  onMouseLeave={handleMoreMouseLeave}
                  style={{ position: 'relative', display: 'inline-block' }}
                >
                  <button
                    type="button"
                    onClick={() => setMoreMenuOpen((prev) => !prev)}
                    className="portal-nav-link"
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      whiteSpace: 'nowrap',
                      fontFamily: 'inherit',
                      fontSize: 14,
                      fontWeight: 700,
                      color: moreMenuOpen ? 'var(--purple)' : '#475569',
                      padding: '6px 4px',
                    }}
                    aria-expanded={moreMenuOpen}
                    aria-haspopup="true"
                  >
                    <span>{t('nav.more', {}, 'More')}</span>
                    <Icon
                      name="chevronDown"
                      size={13}
                      style={{
                        transform: moreMenuOpen ? 'rotate(180deg)' : 'none',
                        transition: 'transform 0.15s ease',
                      }}
                    />
                  </button>

                  {moreMenuOpen && (
                    <div
                      className="portal-nav-dropdown"
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 8px)',
                        left: 0,
                        minWidth: 160,
                        background: '#ffffff',
                        borderRadius: 10,
                        boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12), 0 2px 6px rgba(15, 23, 42, 0.04)',
                        border: '1px solid #eeebf8',
                        padding: '6px',
                        zIndex: 250,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                      }}
                    >
                      <a
                        href="#services"
                        onClick={() => setMoreMenuOpen(false)}
                        className="portal-nav-link"
                        style={{
                          display: 'block',
                          padding: '9px 14px',
                          borderRadius: 6,
                          textDecoration: 'none',
                          color: '#475569',
                          fontSize: 14,
                          fontWeight: 700,
                          fontFamily: 'inherit',
                          whiteSpace: 'nowrap',
                          transition: 'all 0.15s ease',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = '#f8f7fd';
                          e.currentTarget.style.color = 'var(--purple)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent';
                          e.currentTarget.style.color = '#475569';
                        }}
                      >
                        {t('nav.services', {}, 'Services')}
                      </a>

                      <a
                        href="#about"
                        onClick={() => setMoreMenuOpen(false)}
                        className="portal-nav-link"
                        style={{
                          display: 'block',
                          padding: '9px 14px',
                          borderRadius: 6,
                          textDecoration: 'none',
                          color: '#475569',
                          fontSize: 14,
                          fontWeight: 700,
                          fontFamily: 'inherit',
                          whiteSpace: 'nowrap',
                          transition: 'all 0.15s ease',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = '#f8f7fd';
                          e.currentTarget.style.color = 'var(--purple)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent';
                          e.currentTarget.style.color = '#475569';
                        }}
                      >
                        {t('nav.about', {}, 'About Us')}
                      </a>

                      <a
                        href="#testimonials"
                        onClick={() => setMoreMenuOpen(false)}
                        className="portal-nav-link"
                        style={{
                          display: 'block',
                          padding: '9px 14px',
                          borderRadius: 6,
                          textDecoration: 'none',
                          color: '#475569',
                          fontSize: 14,
                          fontWeight: 700,
                          fontFamily: 'inherit',
                          whiteSpace: 'nowrap',
                          transition: 'all 0.15s ease',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = '#f8f7fd';
                          e.currentTarget.style.color = 'var(--purple)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent';
                          e.currentTarget.style.color = '#475569';
                        }}
                      >
                        {t('nav.testimonials', {}, 'Testimonials')}
                      </a>
                    </div>
                  )}
                </div>
              </>
            )}
          </nav>

          {/* Desktop Action Buttons */}
          <div className="portal-desktop-actions">
            <button
              type="button"
              onClick={handleContactClick}
              className="portal-contact-btn"
              style={{
                background: 'var(--purple)',
                color: '#ffffff',
                border: 'none',
                borderRadius: 8,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                transition: 'background 0.2s ease',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                boxShadow: '0 2px 6px rgba(109, 40, 217, 0.2)',
              }}
              onMouseOver={(e) => (e.currentTarget.style.background = '#581c87')}
              onMouseOut={(e) => (e.currentTarget.style.background = 'var(--purple)')}
            >
              <Icon name="mail" size={14} />
              {t('nav.contact', {}, 'Contact Us')}
            </button>

            <LocaleSelector compact={true} showLabels={true} />

            {user ? (
              <a
                href="/dashboard"
                className="portal-crm-btn"
                style={{
                  background: '#1e1b2e',
                  color: '#ffffff',
                  fontWeight: 700,
                  textDecoration: 'none',
                  borderRadius: 8,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  transition: 'background 0.2s ease',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                <Icon name="home" size={14} /> {t('nav.crm_dashboard', {}, 'CRM Dashboard')} →
              </a>
            ) : (
              <a
                href="/login"
                className="portal-staff-login-btn"
                style={{
                  color: '#1e1b2e',
                  background: '#f1f5f9',
                  fontWeight: 700,
                  textDecoration: 'none',
                  borderRadius: 8,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  border: '1px solid #e2e8f0',
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = '#e2e8f0';
                  e.currentTarget.style.borderColor = '#cbd5e1';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = '#f1f5f9';
                  e.currentTarget.style.borderColor = '#e2e8f0';
                }}
              >
                <Icon name="user" size={13} />
                {t('nav.login', {}, 'Login')}
              </a>
            )}
          </div>

          {/* Mobile Hamburger Toggle Button */}
          <button
            type="button"
            className="portal-mobile-hamburger"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            title="Toggle navigation"
          >
            <Icon name={mobileMenuOpen ? 'x' : 'menu'} size={24} />
          </button>
        </div>

        {/* Mobile Collapsible Navigation Drawer */}
        <div
          className={`portal-mobile-backdrop ${mobileMenuOpen ? 'open' : ''}`}
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
        <div className={`portal-mobile-drawer ${mobileMenuOpen ? 'open' : ''}`}>
          <div className="portal-mobile-drawer-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0, minWidth: 'max-content' }}>
              <img
                src={getSafeLogo(config?.nav?.logo_url, config?.branding?.logoUrl)}
                alt={config?.nav?.brand_text || (config?.company_name || "propertee")}
                width="32"
                height="32"
                decoding="async"
                onError={(e) => { e.currentTarget.src = '/logo.png'; }}
                style={{ height: 32, width: 32, objectFit: 'contain', flexShrink: 0 }}
              />
              <span style={{ fontWeight: 800, fontSize: 16.5, color: '#1e1b2e', letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>
                {config?.nav?.brand_text || (config?.company_name || "propertee")}
              </span>
            </div>
            <button
              type="button"
              className="portal-mobile-close-btn"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
            >
              <Icon name="x" size={20} />
            </button>
          </div>

          <div style={{ padding: '12px 16px', borderBottom: '1px solid #f1f0f7', display: 'flex', justifyContent: 'center' }}>
            <LocaleSelector compact={true} showLabels={true} />
          </div>

          <nav className="portal-mobile-nav-links">
            {config?.nav?.nav_links && Array.isArray(config.nav.nav_links) && config.nav.nav_links.length > 0 ? (
              <>
                {config.nav.nav_links
                  .filter((link) => {
                    const href = (link.href || '').toLowerCase();
                    const label = (link.label || '').toLowerCase();
                    return !href.includes('contact') && !href.includes('agenc') && !label.includes('agenc');
                  })
                  .map((link, idx) => {
                    const href = (link.href || '').toLowerCase();
                    const iconName = href.includes('about')
                      ? 'info'
                      : href.includes('service')
                      ? 'briefcase'
                      : href.includes('propert')
                      ? 'building'
                      : href.includes('develop')
                      ? 'layers'
                      : href.includes('agenc')
                      ? 'building'
                      : href.includes('testim')
                      ? 'star'
                      : href.includes('car') || href.includes('vehicle')
                      ? 'car'
                      : 'home';
                    return (
                      <a
                        key={link.href || idx}
                        href={link.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`portal-mobile-nav-item ${link.href === '/' ? 'active' : ''}`}
                      >
                        <Icon name={iconName} size={18} />
                        <span>{getNavLabel(link)}</span>
                      </a>
                    );
                  })}
                {config?.cars_enabled && !config.nav.nav_links.some((l) => (l.href || '').toLowerCase().includes('car')) && (
                  <a
                    href="/cars"
                    onClick={() => setMobileMenuOpen(false)}
                    className="portal-mobile-nav-item"
                    style={{ color: '#ea580c', fontWeight: 700 }}
                  >
                    <Icon name="car" size={18} />
                    <span>{t('nav.cars', {}, 'Cars')}</span>
                  </a>
                )}
              </>
            ) : (
              <>
                <a
                  href="/"
                  onClick={() => setMobileMenuOpen(false)}
                  className="portal-mobile-nav-item active"
                >
                  <Icon name="home" size={18} />
                  <span>{t('nav.home', {}, 'Home')}</span>
                </a>
                <a
                  href="#about"
                  onClick={() => setMobileMenuOpen(false)}
                  className="portal-mobile-nav-item"
                >
                  <Icon name="info" size={18} />
                  <span>{t('nav.about', {}, 'About Us')}</span>
                </a>
                <a
                  href="#services"
                  onClick={() => setMobileMenuOpen(false)}
                  className="portal-mobile-nav-item"
                >
                  <Icon name="briefcase" size={18} />
                  <span>{t('nav.services', {}, 'Services')}</span>
                </a>
                <a
                  href="#properties"
                  onClick={() => setMobileMenuOpen(false)}
                  className="portal-mobile-nav-item"
                >
                  <Icon name="building" size={18} />
                  <span>{t('nav.properties', {}, 'Properties')}</span>
                </a>
                <a
                  href="#developments"
                  onClick={() => setMobileMenuOpen(false)}
                  className="portal-mobile-nav-item"
                >
                  <Icon name="layers" size={18} />
                  <span>{t('nav.developments_offplan', {}, 'Developments & Off-Plan')}</span>
                </a>
                {config?.cars_enabled && (
                  <a
                    href="/cars"
                    onClick={() => setMobileMenuOpen(false)}
                    className="portal-mobile-nav-item"
                    style={{ color: '#ea580c', fontWeight: 700 }}
                  >
                    <Icon name="car" size={18} />
                    <span>{t('nav.cars', {}, 'Cars')}</span>
                  </a>
                )}
                <a
                  href="#testimonials"
                  onClick={() => setMobileMenuOpen(false)}
                  className="portal-mobile-nav-item"
                >
                  <Icon name="star" size={18} />
                  <span>{t('nav.testimonials', {}, 'Testimonials')}</span>
                </a>
              </>
            )}
          </nav>

          <div className="portal-mobile-drawer-actions">
            <button
              type="button"
              className="btn btn-primary"
              style={{
                width: '100%',
                justifyContent: 'center',
                background: 'var(--purple)',
                color: '#ffffff',
                fontWeight: 700,
                padding: '12px 18px',
                borderRadius: 8,
                fontSize: 14,
                marginBottom: 10,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
              onClick={handleContactClick}
            >
              <Icon name="mail" size={16} /> {t('nav.contact', {}, 'Contact Us')}
            </button>
            {user ? (
              <a
                href="/dashboard"
                className="btn"
                style={{
                  width: '100%',
                  justifyContent: 'center',
                  background: 'var(--purple)',
                  color: '#ffffff',
                  textDecoration: 'none',
                  padding: '12px 18px',
                  borderRadius: 8,
                  fontSize: 14,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  boxSizing: 'border-box'
                }}
                onClick={() => setMobileMenuOpen(false)}
              >
                <Icon name="home" size={16} /> {t('nav.crm_dashboard', {}, 'CRM Dashboard')} →
              </a>
            ) : (
              <a
                href="/login"
                className="btn btn-outline"
                style={{
                  width: '100%',
                  justifyContent: 'center',
                  textDecoration: 'none',
                  padding: '12px 18px',
                  borderRadius: 8,
                  fontSize: 14,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  boxSizing: 'border-box'
                }}
                onClick={() => setMobileMenuOpen(false)}
              >
                <Icon name="user" size={16} /> {t('nav.login', {}, 'Login')}
              </a>
            )}
          </div>

          <div className="portal-mobile-drawer-contact">
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8 }}>
              Direct Agency Support
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: 13, color: '#475569' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="phone" size={13} style={{ color: 'var(--purple, #7c3aed)', flexShrink: 0 }} />
                <span>{agencyLocation.phone || '+1 (202) 555-0100'}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="mail" size={13} style={{ color: 'var(--purple, #7c3aed)', flexShrink: 0 }} />
                <span>{agencyLocation.email || 'contact@propertee.com'}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="pin" size={13} style={{ color: 'var(--purple, #7c3aed)', flexShrink: 0 }} />
                <span>{agencyLocation.address || '1 Market Street, Downtown'}</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ── Hero Section with Background Building Image ───── */}
      <section
        style={{
          backgroundImage: (config?.hero?.background_image_url && !config.hero.background_image_url.includes('ftcdn'))
            ? `url('${config.hero.background_image_url}')`
            : "url('/hero-building-bg.webp'), url('/hero-building-bg.png')",
          backgroundPosition: 'center bottom',
          backgroundSize: 'cover',
          backgroundRepeat: 'no-repeat',
          padding: '80px 20px 85px',
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 560,
        }}
      >
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            width: '100%',
            maxWidth: 920,
            margin: '0 auto',
          }}
        >
          {/* Glassmorphic Central Box */}
          <div className="hero-glass-box">
            <h1 className="hero-heading" style={{ whiteSpace: 'pre-line' }}>
              {config?.hero?.headline || config?.hero?.heading || t('portal.hero_title', {}, 'Find Your Dream Property in Ethiopia & Beyond')}
            </h1>

            <p className="hero-subtext">
              {config?.hero?.subheadline || config?.hero?.description || t('portal.hero_subtitle', {}, 'Discover verified premium residences, luxury apartments, and prime investment properties with transparent pricing and dedicated real estate advisors.')}
            </p>

            {config?.hero?.search_bar_enabled !== false ? (
              /* Clean White Floating Search Bar */
              <div className="hero-filter-bar">
                {/* Left 3-tier vertical tabs: Rent / Buy / Sell */}
                <div className="hero-filter-tabs">
                  {[
                    { key: 'rent', label: t('portal.rent', {}, 'Rent') },
                    { key: 'sale', label: t('portal.buy', {}, 'Buy') },
                    { key: 'sell', label: t('portal.sell', {}, 'Sell') },
                  ].map((tab) => {
                    const isActive = listingType === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => {
                          setListingType(tab.key);
                          if (tab.key === 'sell') {
                            toast.info('Selected Sell. Click Get Valuation or enter details to list your property.');
                          }
                        }}
                        className={`hero-tab-btn ${isActive ? 'active' : ''}`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* Location Section */}
                <div
                  ref={locDropdownRef}
                  className="hero-filter-field hero-field-location"
                  onMouseEnter={handleLocMouseEnter}
                  onMouseLeave={handleLocMouseLeave}
                >
                  <div className="hero-field-label">{t('portal.location', {}, 'LOCATION')}</div>
                  <div className="hero-field-input-wrap">
                    <span className="hero-field-icon">
                      <Icon name="pin" size={16} />
                    </span>
                    <input
                      ref={locInputRef}
                      type="text"
                      placeholder={t('portal.search_placeholder', {}, 'Search by city, neighborhood, or building name...')}
                      value={q}
                      onChange={(e) => {
                        setQ(e.target.value);
                        if (!locDropdownOpen) setLocDropdownOpen(true);
                      }}
                      onFocus={() => {
                        if (locTimerRef.current) clearTimeout(locTimerRef.current);
                        setLocDropdownOpen(true);
                        setTypeDropdownOpen(false);
                        setBudgetDropdownOpen(false);
                      }}
                      onBlur={() => {
                        locTimerRef.current = setTimeout(() => {
                          setLocDropdownOpen(false);
                        }, 200);
                      }}
                      onClick={() => {
                        if (locTimerRef.current) clearTimeout(locTimerRef.current);
                        setLocDropdownOpen(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          if (locTimerRef.current) clearTimeout(locTimerRef.current);
                          setLocDropdownOpen(false);
                          handleHeroSearch(e);
                        }
                      }}
                      className="hero-field-input"
                    />
                    {q ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (locTimerRef.current) clearTimeout(locTimerRef.current);
                          setQ('');
                        }}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: '#94a3b8',
                          cursor: 'pointer',
                          padding: '0 2px',
                          display: 'flex',
                          alignItems: 'center',
                        }}
                        title="Clear"
                      >
                        <Icon name="x" size={13} />
                      </button>
                    ) : (
                      <Icon
                        name="chevronDown"
                        size={12}
                        onClick={() => {
                          if (locTimerRef.current) clearTimeout(locTimerRef.current);
                          setLocDropdownOpen(!locDropdownOpen);
                          setTypeDropdownOpen(false);
                          setBudgetDropdownOpen(false);
                        }}
                        style={{
                          color: '#94a3b8',
                          transform: locDropdownOpen ? 'rotate(180deg)' : 'none',
                          transition: 'transform 0.15s ease',
                          flexShrink: 0,
                          cursor: 'pointer',
                        }}
                      />
                    )}
                  </div>

                  {locDropdownOpen && (
                    <div
                      className="hero-custom-dropdown"
                      style={{
                        left: 0,
                        minWidth: 260,
                        width: 'max-content',
                        maxWidth: 320,
                      }}
                    >
                      <div className="hero-dropdown-header">
                        {q.trim() ? t('portal.matching_locations', {}, 'Matching Locations') : t('portal.popular_locations', {}, 'Select Location')}
                      </div>
                      {q.trim() && (
                        <button
                          type="button"
                          className="hero-dropdown-item"
                          onClick={() => {
                            if (locTimerRef.current) clearTimeout(locTimerRef.current);
                            setLocDropdownOpen(false);
                            handleHeroSearch();
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Icon name="search" size={13} style={{ color: 'var(--purple, #7c3aed)' }} />
                            <span>Search for "<strong>{q.trim()}</strong>"</span>
                          </div>
                        </button>
                      )}
                      {q.trim() && (
                        <button
                          type="button"
                          className="hero-dropdown-item"
                          onClick={() => {
                            if (locTimerRef.current) clearTimeout(locTimerRef.current);
                            setQ('');
                            setLocDropdownOpen(false);
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Icon name="globe" size={13} style={{ color: '#94a3b8' }} />
                            <span>{t('portal.all_locations', {}, 'All Locations')}</span>
                          </div>
                        </button>
                      )}
                      {filteredLocations.slice(0, 8).map((loc) => {
                        const isSelected = q.trim().toLowerCase() === loc.toLowerCase();
                        return (
                          <button
                            key={loc}
                            type="button"
                            className={`hero-dropdown-item ${isSelected ? 'active' : ''}`}
                            onClick={() => {
                              if (locTimerRef.current) clearTimeout(locTimerRef.current);
                              setQ(loc);
                              setLocDropdownOpen(false);
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <Icon name="pin" size={13} style={{ color: isSelected ? 'var(--purple, #7c3aed)' : '#94a3b8' }} />
                              <span>{loc}</span>
                            </div>
                            {isSelected && <Icon name="check" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Property Type Section */}
                <div
                  ref={typeDropdownRef}
                  className="hero-filter-field hero-field-type"
                  onMouseEnter={handleTypeMouseEnter}
                  onMouseLeave={handleTypeMouseLeave}
                >
                  <div className="hero-field-label">{t('portal.property_type', {}, 'PROPERTY TYPE')}</div>
                  <div
                    className="hero-field-input-wrap"
                    onClick={() => {
                      if (typeTimerRef.current) clearTimeout(typeTimerRef.current);
                      setTypeDropdownOpen((prev) => !prev);
                      setLocDropdownOpen(false);
                      setBudgetDropdownOpen(false);
                    }}
                  >
                    <span className="hero-field-icon">
                      <Icon name="home" size={16} />
                    </span>
                    <button
                      type="button"
                      className="hero-field-dropdown-btn"
                    >
                      <span className={`hero-field-dropdown-value ${selectedType ? 'selected' : ''}`}>
                        {currentTypeObj.label}
                      </span>
                      <Icon
                        name="chevronDown"
                        size={12}
                        style={{
                          color: '#94a3b8',
                          transform: typeDropdownOpen ? 'rotate(180deg)' : 'none',
                          transition: 'transform 0.15s ease',
                          flexShrink: 0,
                          marginLeft: 4,
                        }}
                      />
                    </button>
                  </div>

                  {typeDropdownOpen && (
                    <div
                      className="hero-custom-dropdown"
                      style={{
                        left: 0,
                        minWidth: 250,
                      }}
                    >
                      <div className="hero-dropdown-header">
                        {t('portal.select_property_type', {}, 'Property Type')}
                      </div>
                      {PROPERTY_TYPE_OPTIONS.map((item) => {
                        const isSelected = selectedType === item.value;
                        return (
                          <button
                            key={item.value}
                            type="button"
                            className={`hero-dropdown-item ${isSelected ? 'active' : ''}`}
                            onClick={() => {
                              if (typeTimerRef.current) clearTimeout(typeTimerRef.current);
                              setSelectedType(item.value);
                              setTypeDropdownOpen(false);
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <Icon name={item.icon || 'home'} size={15} style={{ color: isSelected ? 'var(--purple, #7c3aed)' : '#94a3b8', flexShrink: 0 }} />
                              <div>
                                <div style={{ fontWeight: isSelected ? 800 : 600 }}>{item.label}</div>
                                {item.desc && (
                                  <div style={{ fontSize: 10.5, color: '#94a3b8', fontWeight: 400 }}>{item.desc}</div>
                                )}
                              </div>
                            </div>
                            {isSelected && <Icon name="check" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Budget Section with dynamic currency symbol */}
                <div
                  ref={budgetDropdownRef}
                  className="hero-filter-field hero-field-price"
                  onMouseEnter={handleBudgetMouseEnter}
                  onMouseLeave={handleBudgetMouseLeave}
                >
                  <div className="hero-field-label">{t('portal.budget', {}, 'BUDGET')}</div>
                  <div
                    className="hero-field-input-wrap"
                    onClick={() => {
                      if (budgetTimerRef.current) clearTimeout(budgetTimerRef.current);
                      setBudgetDropdownOpen((prev) => !prev);
                      setLocDropdownOpen(false);
                      setTypeDropdownOpen(false);
                    }}
                  >
                    <span className="hero-field-icon font-bold">{currencySymbol}</span>
                    <button
                      type="button"
                      className="hero-field-dropdown-btn"
                    >
                      <span className={`hero-field-dropdown-value ${priceRange ? 'selected' : ''}`}>
                        {currentBudgetObj.label}
                      </span>
                      <Icon
                        name="chevronDown"
                        size={12}
                        style={{
                          color: '#94a3b8',
                          transform: budgetDropdownOpen ? 'rotate(180deg)' : 'none',
                          transition: 'transform 0.15s ease',
                          flexShrink: 0,
                          marginLeft: 4,
                        }}
                      />
                    </button>
                  </div>

                  {budgetDropdownOpen && (
                    <div
                      className="hero-custom-dropdown"
                      style={{
                        right: 0,
                        minWidth: 240,
                      }}
                    >
                      <div className="hero-dropdown-header">
                        {t('portal.budget_range', {}, 'Budget Range')}
                      </div>
                      {BUDGET_OPTIONS.map((item) => {
                        const isSelected = priceRange === item.value;
                        return (
                          <button
                            key={item.value}
                            type="button"
                            className={`hero-dropdown-item ${isSelected ? 'active' : ''}`}
                            onClick={() => {
                              if (budgetTimerRef.current) clearTimeout(budgetTimerRef.current);
                              setPriceRange(item.value);
                              setBudgetDropdownOpen(false);
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: isSelected ? 800 : 600 }}>{item.label}</div>
                              {item.desc && (
                                <div style={{ fontSize: 10.5, color: '#94a3b8', fontWeight: 400 }}>{item.desc}</div>
                              )}
                            </div>
                            {isSelected && <Icon name="check" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Search / Action Button */}
                <button
                  type="button"
                  onClick={handleHeroSearch}
                  className="hero-search-btn"
                >
                  {listingType === 'sell' ? t('portal.sell', {}, 'Get Valuation') : t('portal.search_btn', {}, 'Search')}
                </button>
              </div>
            ) : (
              /* If search bar is disabled, display CTAs */
              <div style={{ display: 'flex', gap: 14, justifyContent: 'center', marginTop: 24, flexWrap: 'wrap' }}>
                <a
                  href={config?.hero?.primary_cta?.href || '#properties'}
                  className="btn btn-primary"
                  style={{ padding: '14px 32px', fontSize: 15, borderRadius: 10, background: 'var(--purple)', color: '#fff', textDecoration: 'none', fontWeight: 700 }}
                >
                  {config?.hero?.primary_cta?.label || 'Explore Properties'}
                </a>
                <a
                  href={config?.hero?.secondary_cta?.href || '#contact'}
                  className="btn btn-outline"
                  style={{ padding: '14px 32px', fontSize: 15, borderRadius: 10, background: '#fff', color: 'var(--ink)', textDecoration: 'none', fontWeight: 700, border: '1px solid #d1d5db' }}
                >
                  {config?.hero?.secondary_cta?.label || 'Contact Broker'}
                </a>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Automotive Showroom promo band when cars module is enabled */}
      {config?.cars_enabled && (
        <aside
          role="region"
          aria-label="Automotive Showroom Announcement"
          style={{
            background: 'linear-gradient(90deg, #09090b 0%, #18181b 100%)',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            padding: '12px 20px',
            color: '#ffffff',
          }}
        >
          <div
            style={{
              maxWidth: 1200,
              margin: '0 auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 30,
                  height: 30,
                  borderRadius: 6,
                  background: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
                  color: '#ffffff',
                }}
              >
                <Icon name="car" size={16} />
              </span>
              <div>
                <span style={{ fontWeight: 700, fontSize: 14 }}>
                  {t('portal.cars_promo_title', {}, 'Looking for vehicles?')}
                </span>{' '}
                <span style={{ color: '#a1a1aa', fontSize: 13 }}>
                  {t('portal.cars_promo_sub', {}, 'Explore our certified automotive showroom with transparent pricing & duty status.')}
                </span>
              </div>
            </div>
            <a
              href="/cars"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 14px',
                borderRadius: 6,
                background: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
                color: '#ffffff',
                fontSize: 13,
                fontWeight: 700,
                textDecoration: 'none',
                transition: 'opacity 0.15s ease',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.opacity = '0.9'; }}
              onMouseLeave={(e) => { e.currentTarget.style.opacity = '1'; }}
            >
              {t('portal.explore_cars', {}, 'Explore Cars')} →
            </a>
          </div>
        </aside>
      )}

      {/* ── Stats & Trust Proof Bar ─────────────────────────────── */}
      {config?.stats?.enabled !== false && (
        <section className="portal-stats-section">
          <div className="portal-stats-grid">
            {config?.stats?.items && Array.isArray(config.stats.items) && config.stats.items.length > 0 ? (
              config.stats.items.map((item, idx) => {
                const val = item.manual_value || (idx === 0 ? heroReviews : idx === 1 ? heroProjects : idx === 2 ? heroRating : heroBrands);
                return (
                  <div key={idx} className="portal-stat-item">
                    <div className="portal-stat-num">
                      {item.prefix || ''}<AnimatedCounter value={Number(val) || 0} suffix={item.suffix || ''} duration={1800} />
                    </div>
                    <div className="portal-stat-lbl">{item.label}</div>
                  </div>
                );
              })
            ) : (
              <>
                {/* Stat 1 */}
                <div className="portal-stat-item">
                  <div className="portal-stat-num">
                    <AnimatedCounter value={heroReviews} suffix="+" duration={1800} />
                  </div>
                  <div className="portal-stat-lbl">Reviews</div>
                </div>

                {/* Stat 2 */}
                <div className="portal-stat-item">
                  <div className="portal-stat-num">
                    <AnimatedCounter value={heroProjects} suffix="+" duration={1800} />
                  </div>
                  <div className="portal-stat-lbl">Projects &amp; Properties</div>
                </div>

                {/* Stat 3 */}
                <div className="portal-stat-item">
                  <div className="portal-stat-num">
                    <AnimatedCounter value={heroRating} suffix="%" duration={1800} />
                  </div>
                  <div className="portal-stat-lbl">Positive Rating</div>
                </div>

                {/* Trusted By */}
                <div className="portal-trusted-stat">
                  <div className="portal-trusted-title">Trusted By</div>
                  <div className="portal-trusted-sub">
                    <AnimatedCounter value={heroBrands} suffix="+" duration={1800} /> Partner brands &amp; developers
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Brand Logos Bar: Continuous Infinite Marquee Loop (Exiting Left, Entering Right) */}
          <div style={{ background: '#ffffff', borderTop: '1px solid #e2e8f0', padding: '18px 0', overflow: 'hidden' }}>
            <div className="hero-marquee-container" style={{ direction: 'ltr' }}>
              <div className="hero-marquee-track">
                <div className="hero-marquee-group">
                  {[...HERO_BRANDS_LIST, ...HERO_BRANDS_LIST].map((brand, idx) => (
                    <div key={`g1-${brand.id}-${idx}`} className="hero-brand-item">
                      {brand.type === 'icon_text' ? (
                        <span style={{ fontSize: 17.5, fontWeight: 700, color: '#475569', display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 2L2 19.5h20L12 2zm0 3.8L18.5 17H5.5L12 5.8z"/>
                          </svg>
                          {brand.name}
                        </span>
                      ) : brand.name === 'umbraco' ? (
                        <span style={{ fontSize: 18.5, fontWeight: 800, color: '#475569', letterSpacing: '-0.01em' }}>
                          {brand.name}
                        </span>
                      ) : brand.name === 'Brightpearl' ? (
                        <span style={{ fontSize: 17.5, fontWeight: 800, color: '#475569' }}>
                          {brand.name}
                        </span>
                      ) : (
                        <span style={{ fontSize: 18.5, fontWeight: 800, color: '#475569', letterSpacing: '-0.02em' }}>
                          {brand.name}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <div className="hero-marquee-group" aria-hidden="true">
                  {[...HERO_BRANDS_LIST, ...HERO_BRANDS_LIST].map((brand, idx) => (
                    <div key={`g2-${brand.id}-${idx}`} className="hero-brand-item">
                      {brand.type === 'icon_text' ? (
                        <span style={{ fontSize: 17.5, fontWeight: 700, color: '#475569', display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 2L2 19.5h20L12 2zm0 3.8L18.5 17H5.5L12 5.8z"/>
                          </svg>
                          {brand.name}
                        </span>
                      ) : brand.name === 'umbraco' ? (
                        <span style={{ fontSize: 18.5, fontWeight: 800, color: '#475569', letterSpacing: '-0.01em' }}>
                          {brand.name}
                        </span>
                      ) : brand.name === 'Brightpearl' ? (
                        <span style={{ fontSize: 17.5, fontWeight: 800, color: '#475569' }}>
                          {brand.name}
                        </span>
                      ) : (
                        <span style={{ fontSize: 18.5, fontWeight: 800, color: '#475569', letterSpacing: '-0.02em' }}>
                          {brand.name}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Featured Listings ──────────────────────────────────── */}
      {featuredList.length > 0 && config?.featured_listings?.enabled !== false && (
        <section
          id="featured"
          style={{
            maxWidth: 1240,
            margin: '90px auto 70px',
            padding: '0 24px',
            ...(config?.featured_listings?.background_image_url
              ? {
                  backgroundImage: `linear-gradient(rgba(255,255,255,0.92), rgba(255,255,255,0.92)), url('${config.featured_listings.background_image_url}')`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  borderRadius: 24,
                  padding: '40px 24px',
                }
              : {}),
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 24 }}>
            <div>
              <div style={{ color: 'var(--purple)', fontWeight: 800, fontSize: 12, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                {config?.featured_listings?.subheading || t('portal.exclusive_selections', {}, 'Exclusive Selections')}
              </div>
              <h2 style={{ fontSize: 28, fontWeight: 800, margin: '4px 0 0' }}>
                {config?.featured_listings?.heading || t('portal.featured_title', {}, 'Featured Properties')}
              </h2>
            </div>
            <a href="#properties" className="portal-nav-link" style={{ fontSize: 13, padding: '4px 8px' }}>
              {t('portal.view_all_properties', {}, 'View all properties')} →
            </a>
          </div>

          <div className="portal-card-grid">
            {paginatedFeatured.map((p) => (
              <div
                key={p.id}
                onClick={() => openPropertyDetails(p)}
                className="portal-prop-card"
              >
                <div className="card-img-wrap" style={{ height: 220, position: 'relative', overflow: 'hidden', backgroundColor: '#eeeafc' }}>
                  <img
                    src={assetUrl(p.cover_thumbnail || p.cover) || '/hero-building-bg.webp'}
                    alt={p.title}
                    className="card-img"
                    width="380"
                    height="220"
                    loading="lazy"
                    decoding="async"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', aspectRatio: '380/220' }}
                    onError={(e) => {
                      e.target.src = '/hero-building-bg.webp';
                    }}
                  />
                  <div style={{ position: 'absolute', top: 14, left: 14, display: 'flex', gap: 8, zIndex: 2 }}>
                    <span className="badge new" style={{ background: 'var(--purple)', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Icon name="star" size={11} style={{ fill: 'currentColor' }} />
                      <span>Featured</span>
                    </span>
                    <span className="badge available" style={{ background: '#fff', color: '#16a34a', fontWeight: 800 }}>
                      {p.listing_type === 'rent' ? 'For Rent' : 'For Sale'}
                    </span>
                  </div>
                  <div
                    className="card-price-badge"
                    style={{
                      position: 'absolute',
                      bottom: 14,
                      left: 14,
                      background: 'rgba(0,0,0,0.68)',
                      backdropFilter: 'blur(6px)',
                      color: '#fff',
                      padding: '6px 12px',
                      borderRadius: 10,
                      fontWeight: 800,
                      fontSize: 17,
                      zIndex: 2,
                    }}
                  >
                    {money(p.price, { fromCurrency: p.currency, showOriginal: true })}
                    {p.listing_type === 'rent' ? '/mo' : ''}
                  </div>
                </div>

                <div style={{ padding: 18 }}>
                  <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>{p.title}</div>
                  <div style={{ color: 'var(--muted)', fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 14 }}>
                    <Icon name="pin" size={13} /> {p.location || 'Prime Location'}
                  </div>

                  <div style={{ display: 'flex', gap: 14, fontSize: 12, color: '#555', borderTop: '1px solid #f1f0f7', paddingTop: 12 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Icon name="bed" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                      <span>{num(p.bedrooms)} Beds</span>
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Icon name="bath" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                      <span>{num(p.bathrooms)} Baths</span>
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Icon name="ruler" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                      <span>{num(p.size_sqft)} sqft</span>
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Featured Properties Pagination */}
          {totalFeaturedPages > 1 && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: 28,
                flexWrap: 'wrap',
                gap: 14,
                paddingTop: 18,
                borderTop: '1px solid #eeebf8',
              }}
            >
              <div style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 600 }}>
                Showing {(featuredPage - 1) * FEATURED_PAGE_SIZE + 1} to{' '}
                {Math.min(featuredPage * FEATURED_PAGE_SIZE, featuredList.length)} of {featuredList.length} featured properties
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => handleFeaturedPageChange(featuredPage - 1)}
                  disabled={featuredPage <= 1}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 14px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: featuredPage <= 1 ? '#f1f5f9' : '#ffffff',
                    color: featuredPage <= 1 ? '#94a3b8' : '#334155',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: featuredPage <= 1 ? 'not-allowed' : 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  ← Prev
                </button>

                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {getVisiblePageNumbers(featuredPage, totalFeaturedPages).map((pNum, idx) => {
                    if (pNum === '...') {
                      return (
                        <span key={`f-ellipsis-${idx}`} style={{ padding: '0 4px', color: '#94a3b8', fontWeight: 700 }}>
                          …
                        </span>
                      );
                    }
                    const isActive = pNum === featuredPage;
                    return (
                      <button
                        key={pNum}
                        type="button"
                        onClick={() => handleFeaturedPageChange(pNum)}
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 8,
                          border: isActive ? 'none' : '1px solid #e2e8f0',
                          background: isActive ? 'var(--purple)' : '#ffffff',
                          color: isActive ? '#ffffff' : '#475569',
                          fontSize: 12.5,
                          fontWeight: 800,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          transition: 'all 0.15s ease',
                          boxShadow: isActive ? '0 4px 10px rgba(109, 40, 217, 0.25)' : 'none',
                        }}
                      >
                        {pNum}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => handleFeaturedPageChange(featuredPage + 1)}
                  disabled={featuredPage >= totalFeaturedPages}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 14px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: featuredPage >= totalFeaturedPages ? '#f1f5f9' : '#ffffff',
                    color: featuredPage >= totalFeaturedPages ? '#94a3b8' : '#334155',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: featuredPage >= totalFeaturedPages ? 'not-allowed' : 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  Next →
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ── Main Properties Directory ───────────────────────────── */}
      {config?.properties_directory?.enabled !== false && (
        <section
          id="properties"
          style={{
            maxWidth: 1240,
            margin: '0 auto 80px',
            padding: '0 24px',
            ...(config?.properties_directory?.background_image_url
              ? {
                  backgroundImage: `linear-gradient(rgba(255,255,255,0.94), rgba(255,255,255,0.94)), url('${config.properties_directory.background_image_url}')`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  borderRadius: 24,
                  padding: '40px 24px',
                }
              : {}),
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 14 }}>
            <div>
              <div style={{ color: 'var(--purple)', fontWeight: 800, fontSize: 12, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                {config?.properties_directory?.subheading || t('portal.portfolio_catalog', {}, 'Portfolio Catalog')}
              </div>
              <h2 style={{ fontSize: 28, fontWeight: 800, margin: '4px 0 0' }}>
                {config?.properties_directory?.heading || t('portal.available_properties', {}, 'Available Properties')}
              </h2>
            </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid #e0dced', background: '#fff', fontSize: 13 }}
            >
              <option value="created_at">{t('portal.sort_newest', {}, 'Sort: Newest First')}</option>
              <option value="price">{t('portal.sort_price', {}, 'Sort: Price')}</option>
              <option value="views">{t('portal.sort_popular', {}, 'Sort: Most Popular')}</option>
            </select>
          </div>
        </div>

        {!properties ? (
          <PageLoading />
        ) : properties.length === 0 ? (
          <div style={{ background: '#fff', padding: 40, borderRadius: 20, textAlign: 'center', border: '1px solid var(--line)' }}>
            <EmptyState
              icon="building"
              title="No properties match your filter"
              sub="Try resetting filters or adjusting your budget and location"
              action={
                <Button
                  variant="primary"
                  onClick={handleResetFilters}
                >
                  Reset Filters
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <div className="portal-card-grid">
            {properties.map((p) => (
              <div
                key={p.id}
                onClick={() => openPropertyDetails(p)}
                className="portal-prop-card"
              >
                <div
                  className="card-img-wrap"
                  style={{
                    height: 200,
                    position: 'relative',
                    overflow: 'hidden',
                    backgroundColor: '#eeeafc',
                  }}
                >
                  <img
                    src={assetUrl(p.cover_thumbnail || p.cover) || '/hero-building-bg.webp'}
                    alt={p.title}
                    className="card-img"
                    width="380"
                    height="200"
                    loading="lazy"
                    decoding="async"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', aspectRatio: '380/200' }}
                    onError={(e) => {
                      e.target.src = '/hero-building-bg.webp';
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      top: 12,
                      left: 12,
                      right: 12,
                      display: 'flex',
                      justifyContent: 'space-between',
                      zIndex: 2,
                    }}
                  >
                    <span className="badge available" style={{ background: '#ffffff', color: 'var(--purple)', fontWeight: 800 }}>
                      {p.listing_type === 'rent' ? 'For Rent' : 'For Sale'}
                    </span>
                    <span className="badge" style={{ background: 'rgba(0,0,0,0.65)', color: '#fff', fontWeight: 700 }}>
                      {fmtLabel(p.type)}
                    </span>
                  </div>
                </div>

                <div style={{ padding: 18, display: 'flex', flexDirection: 'column', flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 4 }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--purple)' }}>
                      {money(p.price, { fromCurrency: p.currency, showOriginal: true })}
                      {p.listing_type === 'rent' ? '/mo' : ''}
                    </div>
                    {p.agency_name && (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: '#475569',
                          background: '#f1f5f9',
                          padding: '2px 8px',
                          borderRadius: 6,
                          whiteSpace: 'nowrap',
                          maxWidth: 150,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                        title={`Listed by ${p.agency_name}`}
                      >
                        <Icon name="building" size={12} style={{ color: 'var(--purple, #7c3aed)' }} />
                        <span>{p.agency_name}</span>
                      </span>
                    )}
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>{p.title}</div>
                  <div style={{ color: 'var(--muted)', fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 4, marginBottom: 12 }}>
                    <Icon name="pin" size={13} /> {p.location || p.address || 'Central'}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      gap: 12,
                      fontSize: 12,
                      color: '#555',
                      borderTop: '1px solid #f1f0f7',
                      paddingTop: 12,
                      marginTop: 'auto',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Icon name="bed" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                      <span>{num(p.bedrooms)} Beds</span>
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Icon name="bath" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                      <span>{num(p.bathrooms)} Baths</span>
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Icon name="ruler" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                      <span>{num(p.size_sqft)} sqft</span>
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ flex: 1 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        openPropertyDetails(p);
                      }}
                    >
                      View Details
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ flex: 1 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setInquiryModalProp(p);
                      }}
                    >
                      Inquire
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* ── Pagination Controls (Max 3 properties per page) ── */}
          {totalProperties > PAGE_SIZE && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 16,
                marginTop: 36,
                paddingTop: 24,
                borderTop: '1px solid #e2e8f0',
              }}
            >
              <div style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}>
                Showing <strong style={{ color: '#1e293b' }}>{(page - 1) * PAGE_SIZE + 1}</strong>–
                <strong style={{ color: '#1e293b' }}>{Math.min(page * PAGE_SIZE, totalProperties)}</strong> of{' '}
                <strong style={{ color: '#1e293b' }}>{totalProperties}</strong> properties
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => handlePageChange(page - 1)}
                  disabled={page <= 1}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 16px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: page <= 1 ? '#f1f5f9' : '#ffffff',
                    color: page <= 1 ? '#94a3b8' : '#334155',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: page <= 1 ? 'not-allowed' : 'pointer',
                    transition: 'all 0.15s ease',
                    boxShadow: page <= 1 ? 'none' : '0 1px 3px rgba(0,0,0,0.05)',
                  }}
                >
                  ← Previous
                </button>

                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {getVisiblePages().map((pNum, idx) => {
                    if (pNum === '...') {
                      return (
                        <span key={`ellipsis-${idx}`} style={{ padding: '0 6px', color: '#94a3b8', fontWeight: 700 }}>
                          …
                        </span>
                      );
                    }
                    const isActive = pNum === page;
                    return (
                      <button
                        key={pNum}
                        type="button"
                        onClick={() => handlePageChange(pNum)}
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 8,
                          border: isActive ? 'none' : '1px solid #e2e8f0',
                          background: isActive ? 'var(--purple)' : '#ffffff',
                          color: isActive ? '#ffffff' : '#475569',
                          fontSize: 13,
                          fontWeight: 800,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          transition: 'all 0.15s ease',
                          boxShadow: isActive ? '0 4px 10px rgba(109, 40, 217, 0.25)' : '0 1px 3px rgba(0,0,0,0.03)',
                        }}
                      >
                        {pNum}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => handlePageChange(page + 1)}
                  disabled={page >= totalPages}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 16px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: page >= totalPages ? '#f1f5f9' : '#ffffff',
                    color: page >= totalPages ? '#94a3b8' : '#334155',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: page >= totalPages ? 'not-allowed' : 'pointer',
                    transition: 'all 0.15s ease',
                    boxShadow: page >= totalPages ? 'none' : '0 1px 3px rgba(0,0,0,0.05)',
                  }}
                >
                  Next →
                </button>
              </div>
            </div>
          )}
        </>
      )}
      </section>
      )}

      {/* ── Off-Plan & New Developments Section ────────────────── */}
      {config?.developments?.enabled !== false && (
        <section
          id="developments"
          style={{
            maxWidth: 1240,
            margin: '0 auto 80px',
            padding: '0 24px',
            ...(config?.developments?.background_image_url
              ? {
                  backgroundImage: `linear-gradient(rgba(255,255,255,0.92), rgba(255,255,255,0.92)), url('${config.developments.background_image_url}')`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  borderRadius: 24,
                  padding: '40px 24px',
                }
              : {}),
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16, marginBottom: 24 }}>
            <div>
              <div style={{ color: 'var(--purple)', fontWeight: 800, fontSize: 12, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                {config?.developments?.subheading || t('nav.developments_offplan', {}, 'OFF-PLAN & UNDER CONSTRUCTION')}
              </div>
              <h2 style={{ fontSize: 28, fontWeight: 800, margin: '4px 0 0' }}>
                {config?.developments?.heading || t('portal.developments_heading', {}, 'Featured Development Projects')}
              </h2>
            </div>

          {/* Status Filter Tabs */}
          <div style={{ display: 'flex', gap: 6, background: '#edeaf6', padding: 3, borderRadius: 8 }}>
            {[
              { id: 'all', label: t('common.all', {}, 'All') },
              { id: 'under_development', label: t('portal.under_construction', {}, 'Under Construction') },
              { id: 'pre_launch', label: t('portal.pre_launch', {}, 'Pre-Launch') },
              { id: 'completed', label: t('portal.completed', {}, 'Completed') },
            ].map((tab) => {
              const isActive = projectFilterStatus === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setProjectFilterStatus(tab.id)}
                  style={{
                    border: 'none',
                    background: isActive ? '#ffffff' : 'transparent',
                    color: isActive ? '#1e1b2e' : '#64748b',
                    fontWeight: isActive ? 800 : 600,
                    padding: '5px 12px',
                    borderRadius: 6,
                    fontSize: 12,
                    cursor: 'pointer',
                    boxShadow: isActive ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Developments Grid - matching featuredList grid: minmax(320px, 1fr) with gap 24 */}
        {(!publicProjects || publicProjects.length === 0) ? (
          <div style={{ textAlign: 'center', padding: '50px 20px', background: '#fff', borderRadius: 16, border: '1px solid var(--line)' }}>
            <Icon name="layers" size={32} style={{ color: 'var(--muted)', marginBottom: 10 }} />
            <div style={{ fontSize: 15, fontWeight: 700, color: '#1e1b2e' }}>No development projects currently listed</div>
            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>Check back soon for upcoming pre-launch and master-planned projects.</div>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '50px 20px', background: '#fff', borderRadius: 16, border: '1px solid var(--line)' }}>
            <Icon name="layers" size={32} style={{ color: 'var(--muted)', marginBottom: 10 }} />
            <div style={{ fontSize: 15, fontWeight: 700, color: '#1e1b2e' }}>No projects match this status filter</div>
            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>Try selecting another filter or "All" to view developments.</div>
          </div>
        ) : (
          <>
            <div className="portal-card-grid">
              {paginatedProjects.map((proj) => {
                const progress = Number(proj.construction_progress) || 0;
                const availableUnits = proj.available_units_count ?? 0;
                const totalUnits = proj.total_units || proj.total_units_recorded || 0;
                const statusColors = {
                  planning: { bg: '#f1f5f9', text: '#475569', label: 'Planning' },
                  pre_launch: { bg: '#fef3c7', text: '#92400e', label: 'Pre-Launch' },
                  under_development: { bg: '#e0e7ff', text: '#3730a3', label: 'Under Construction' },
                  near_completion: { bg: '#dcfce7', text: '#15803d', label: 'Near Completion' },
                  completed: { bg: '#d1fae5', text: '#065f46', label: 'Completed' },
                };
                const badge = statusColors[proj.status] || { bg: '#e2e8f0', text: '#334155', label: fmtLabel(proj.status) };

                return (
                  <div
                    key={proj.id}
                    className="portal-prop-card"
                    onClick={() => openPublicProjectDetails(proj)}
                  >
                    {/* Card Image Banner with exact height 210px matching portal-prop-card */}
                    <div className="card-img-wrap" style={{ height: 210, position: 'relative', overflow: 'hidden', backgroundColor: '#eeeafc' }}>
                      {proj.cover_image ? (
                        <img
                          src={assetUrl(proj.cover_image)}
                          alt={proj.name}
                          className="card-img"
                          onError={(e) => { e.target.style.display = 'none'; }}
                        />
                      ) : (
                        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.5)', flexDirection: 'column', gap: 6, background: 'linear-gradient(135deg, #1e1b2e 0%, #312e81 100%)' }}>
                          <Icon name="layers" size={36} />
                          <span style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.05em' }}>PROPERTEE ARCHITECTURE</span>
                        </div>
                      )}
                      <div style={{ position: 'absolute', top: 12, left: 12, display: 'flex', gap: 6, zIndex: 2 }}>
                        <span style={{ background: badge.bg, color: badge.text, fontSize: 10.5, fontWeight: 800, padding: '4px 10px', borderRadius: 14, textTransform: 'uppercase', letterSpacing: '0.03em', boxShadow: '0 2px 5px rgba(0,0,0,0.1)' }}>
                          {badge.label}
                        </span>
                        {proj.featured && (
                          <span style={{ background: '#f59e0b', color: '#fff', fontSize: 10.5, fontWeight: 800, padding: '4px 10px', borderRadius: 14, textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Icon name="star" size={11} style={{ fill: 'currentColor' }} />
                            <span>Featured</span>
                          </span>
                        )}
                      </div>
                      {proj.project_type && (
                        <div style={{ position: 'absolute', top: 12, right: 12, background: 'rgba(15, 23, 42, 0.72)', backdropFilter: 'blur(6px)', color: '#fff', fontSize: 10.5, fontWeight: 700, padding: '3px 8px', borderRadius: 6, zIndex: 2 }}>
                          {fmtLabel(proj.project_type)}
                        </div>
                      )}
                      {proj.starting_price && (
                        <div
                          className="card-price-badge"
                          style={{
                            position: 'absolute',
                            bottom: 12,
                            left: 12,
                            background: 'rgba(0,0,0,0.72)',
                            backdropFilter: 'blur(6px)',
                            color: '#fff',
                            padding: '5px 12px',
                            borderRadius: 8,
                            fontWeight: 800,
                            fontSize: 15,
                            zIndex: 2,
                          }}
                        >
                          From {money(proj.starting_price)}
                        </div>
                      )}
                    </div>

                    {/* Compact Content matching portal-prop-card */}
                    <div style={{ padding: '16px 18px 18px', flex: 1, display: 'flex', flexDirection: 'column' }}>
                      <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4, color: '#1e1b2e', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {proj.name}
                      </div>
                      <div style={{ color: 'var(--muted)', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, marginBottom: 12 }}>
                        <Icon name="pin" size={13} /> {proj.location || proj.address || 'Prime District'}
                      </div>

                      {/* Sleek, Compact Construction Progress Bar */}
                      <div style={{ marginBottom: 12, background: '#f8f7fd', padding: '8px 10px', borderRadius: 8, border: '1px solid #eeebf8' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, fontWeight: 700, marginBottom: 4 }}>
                          <span style={{ color: '#475569', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Icon name="activity" size={12} style={{ color: 'var(--purple)' }} />
                            Progress
                          </span>
                          <span style={{ color: 'var(--purple)', fontWeight: 800 }}>{progress}%</span>
                        </div>
                        <div style={{ height: 6, background: '#e2e8f0', borderRadius: 3, overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${Math.min(100, Math.max(0, progress))}%`,
                              height: '100%',
                              background: 'linear-gradient(90deg, #6366f1 0%, #8b5cf6 50%, #a855f7 100%)',
                              borderRadius: 3,
                            }}
                          />
                        </div>
                      </div>

                      {/* Compact Specs Row matching featured properties */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11.5, color: '#555', borderTop: '1px solid #f1f0f7', paddingTop: 10, marginTop: 'auto' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Icon name="key" size={13} style={{ color: 'var(--purple, #7c3aed)' }} />
                          <span>{availableUnits}/{totalUnits} Units</span>
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Icon name="building" size={13} style={{ color: 'var(--purple, #7c3aed)' }} />
                          <span>{proj.buildings_count || 1} Block{proj.buildings_count > 1 ? 's' : ''}</span>
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Icon name="calendar" size={13} style={{ color: 'var(--purple, #7c3aed)' }} />
                          <span>{proj.expected_completion_date ? new Date(proj.expected_completion_date).toLocaleDateString(undefined, { year: 'numeric', month: 'short' }) : 'TBA'}</span>
                        </span>
                      </div>

                      <div style={{ paddingTop: 12 }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPublicProjectDetails(proj);
                          }}
                          style={{
                            width: '100%',
                            padding: '8px 14px',
                            background: '#1e1b2e',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: 8,
                            fontWeight: 700,
                            fontSize: 12.5,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            transition: 'background 0.2s ease',
                          }}
                          onMouseOver={(e) => (e.currentTarget.style.background = 'var(--purple)')}
                          onMouseOut={(e) => (e.currentTarget.style.background = '#1e1b2e')}
                        >
                          <Icon name="layers" size={14} />
                          Explore 360°
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Development Projects Pagination */}
            {totalProjectPages > 1 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: 28,
                  flexWrap: 'wrap',
                  gap: 14,
                  paddingTop: 18,
                  borderTop: '1px solid #eeebf8',
                }}
              >
                <div style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 600 }}>
                  Showing {(projectPage - 1) * PROJECT_PAGE_SIZE + 1} to{' '}
                  {Math.min(projectPage * PROJECT_PAGE_SIZE, filteredProjects.length)} of {filteredProjects.length} development projects
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => handleProjectPageChange(projectPage - 1)}
                    disabled={projectPage <= 1}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '7px 14px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      background: projectPage <= 1 ? '#f1f5f9' : '#ffffff',
                      color: projectPage <= 1 ? '#94a3b8' : '#334155',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: projectPage <= 1 ? 'not-allowed' : 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    ← Prev
                  </button>

                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {getVisiblePageNumbers(projectPage, totalProjectPages).map((pNum, idx) => {
                      if (pNum === '...') {
                        return (
                          <span key={`p-ellipsis-${idx}`} style={{ padding: '0 4px', color: '#94a3b8', fontWeight: 700 }}>
                            …
                          </span>
                        );
                      }
                      const isActive = pNum === projectPage;
                      return (
                        <button
                          key={pNum}
                          type="button"
                          onClick={() => handleProjectPageChange(pNum)}
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 8,
                            border: isActive ? 'none' : '1px solid #e2e8f0',
                            background: isActive ? 'var(--purple)' : '#ffffff',
                            color: isActive ? '#ffffff' : '#475569',
                            fontSize: 12.5,
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            transition: 'all 0.15s ease',
                            boxShadow: isActive ? '0 4px 10px rgba(109, 40, 217, 0.25)' : 'none',
                          }}
                        >
                          {pNum}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleProjectPageChange(projectPage + 1)}
                    disabled={projectPage >= totalProjectPages}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '7px 14px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      background: projectPage >= totalProjectPages ? '#f1f5f9' : '#ffffff',
                      color: projectPage >= totalProjectPages ? '#94a3b8' : '#334155',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: projectPage >= totalProjectPages ? 'not-allowed' : 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
      )}

      {/* ── Services Section ────────────────────────────────────── */}
      {config?.services?.enabled !== false && (
        <section
          id="services"
          style={{
            background: config?.services?.background_image_url
              ? `linear-gradient(rgba(255,255,255,0.92), rgba(255,255,255,0.92)), url('${config.services.background_image_url}') center/cover no-repeat`
              : '#ffffff',
            padding: '70px 24px',
            borderTop: '1px solid var(--line)',
            borderBottom: '1px solid var(--line)',
          }}
        >
          <div style={{ maxWidth: 1240, margin: '0 auto' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
                marginBottom: 28,
                flexWrap: 'wrap',
                gap: 16,
              }}
            >
              <div>
                <div style={{ color: 'var(--purple)', fontWeight: 800, fontSize: 12, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  {config?.services?.subheading || 'Our Capabilities'}
                </div>
                <h2 style={{ fontSize: 32, fontWeight: 800, margin: '6px 0 10px' }}>
                  {config?.services?.heading || 'Comprehensive Real Estate Services'}
                </h2>
                <p style={{ maxWidth: 640, margin: 0, color: 'var(--muted)', fontSize: 14.5, lineHeight: 1.6 }}>
                  {config?.services?.description || (config?.company_name ? `${config.company_name} delivers high-touch representation across residential sales, commercial leasing, off-plan developments, and asset management.` : 'propertee delivers high-touch representation across residential sales, commercial leasing, off-plan developments, and asset management.')}
                </p>
              </div>

              {/* Scroll Controls */}
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => scrollServices('left')}
                  disabled={!canScrollServicesLeft}
                  aria-label="Scroll services left"
                  title="Previous service"
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    background: canScrollServicesLeft ? '#ffffff' : '#f8fafc',
                    color: canScrollServicesLeft ? '#1e1b2e' : '#cbd5e1',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: canScrollServicesLeft ? 'pointer' : 'not-allowed',
                    boxShadow: canScrollServicesLeft ? '0 2px 6px rgba(0,0,0,0.06)' : 'none',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <Icon name="chevronLeft" size={20} />
                </button>
                <button
                  type="button"
                  onClick={() => scrollServices('right')}
                  disabled={!canScrollServicesRight}
                  aria-label="Scroll services right"
                  title="Next service"
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    background: canScrollServicesRight ? '#ffffff' : '#f8fafc',
                    color: canScrollServicesRight ? '#1e1b2e' : '#cbd5e1',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: canScrollServicesRight ? 'pointer' : 'not-allowed',
                    boxShadow: canScrollServicesRight ? '0 2px 6px rgba(0,0,0,0.06)' : 'none',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <Icon name="chevronRight" size={20} />
                </button>
              </div>
            </div>

            <div
              ref={servicesScrollRef}
              onScroll={updateServicesScrollState}
              className="portal-services-scroller"
              style={{
                display: 'flex',
                gap: 20,
                overflowX: 'auto',
                scrollSnapType: 'x mandatory',
                scrollBehavior: 'smooth',
                padding: '6px 4px 18px',
                margin: '0 -4px',
                WebkitOverflowScrolling: 'touch',
              }}
            >
              {(config?.services?.items && Array.isArray(config.services.items) && config.services.items.length > 0
                ? config.services.items
                : [
                    {
                      icon: 'home',
                      title: 'Property Sales & Acquisitions',
                      desc: 'Strategic marketing, certified valuation, and expert negotiation to secure maximum value for buyers and sellers of prime properties.',
                    },
                    {
                      icon: 'key',
                      title: 'Residential Rentals & Leasing',
                      desc: 'Connecting vetted tenants with quality homes, backed by digital lease agreements, tenant screening, and deposit management.',
                    },
                    {
                      icon: 'building',
                      title: 'Commercial & Corporate Leasing',
                      desc: 'Prime corporate offices, retail spaces, and logistics warehouses tailored for expanding enterprises, businesses, and investors.',
                    },
                    {
                      icon: 'layers',
                      title: 'Developments & Off-Plan Advisory',
                      desc: 'Direct master-developer access with unit allocations, architectural plans, construction milestone tracking, and staged payments.',
                    },
                    {
                      icon: 'briefcase',
                      title: 'Property & Asset Management',
                      desc: 'End-to-end landlord representation: automated rent collection, preventive maintenance dispatch, routine inspections, and owner reports.',
                    },
                    {
                      icon: 'globe',
                      title: 'Diaspora & Cross-Border Advisory',
                      desc: 'Specialized concierge for diaspora and international buyers, offering transparent multi-currency transactions, legal escrow, and site tours.',
                    },
                  ]
              ).map((s) => (
                <div
                  key={s.title}
                  style={{
                    flex: '0 0 300px',
                    width: 300,
                    maxWidth: '85vw',
                    scrollSnapAlign: 'start',
                    background: '#f9f8fd',
                    borderRadius: 16,
                    padding: '22px 24px',
                    border: '1px solid #eeebf8',
                    display: 'flex',
                    flexDirection: 'column',
                    boxSizing: 'border-box',
                    transition: 'border-color 0.2s, box-shadow 0.2s',
                  }}
                >
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 12,
                      background: 'var(--purple)',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginBottom: 14,
                      flexShrink: 0,
                    }}
                  >
                    <Icon name={s.icon || 'home'} size={20} />
                  </div>
                  <h3 style={{ margin: '0 0 8px', fontSize: 16.5, fontWeight: 800, letterSpacing: '-0.01em', color: 'var(--ink, #0f172a)' }}>{s.title}</h3>
                  <p style={{ margin: 0, color: '#5a556d', fontSize: 13, lineHeight: 1.55 }}>{s.desc || s.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Meet Our Agents ─────────────────────────────────────── */}
      {config?.agents_section?.enabled !== false && (
        <section
          id="agents"
          style={{
            maxWidth: 1240,
            margin: '80px auto',
            padding: '0 24px',
            ...(config?.agents_section?.background_image_url
              ? {
                  backgroundImage: `linear-gradient(rgba(255,255,255,0.92), rgba(255,255,255,0.92)), url('${config.agents_section.background_image_url}')`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  borderRadius: 24,
                  padding: '40px 24px',
                }
              : {}),
          }}
        >
          <div style={{ textAlign: 'center', marginBottom: 40 }}>
            <div style={{ color: 'var(--purple)', fontWeight: 800, fontSize: 12, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              {config?.agents_section?.subheading || 'Trusted Professionals'}
            </div>
            <h2 style={{ fontSize: 32, fontWeight: 800, margin: '6px 0 10px' }}>
              {config?.agents_section?.heading || 'Meet Our Platform Team'}
            </h2>
            <p style={{ maxWidth: 580, margin: '0 auto', color: 'var(--muted)', fontSize: 14.5 }}>
              {config?.agents_section?.description || 'Our leadership, senior brokers, and licensed advisors dedicated to client success.'}
            </p>
          </div>

        {/* Paginated Auto-Scrolling Looping Carousel (Max 3 persons per page) */}
        <div
          onMouseEnter={() => setIsTeamHovered(true)}
          onMouseLeave={() => setIsTeamHovered(false)}
          style={{ position: 'relative', overflow: 'hidden' }}
        >
          <div
            style={{
              display: 'flex',
              transition: 'transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)',
              transform: `translateX(-${teamPage * 100}%)`,
              width: '100%',
            }}
          >
            {teamPages.map((pageAgents, pageIdx) => (
              <div
                key={pageIdx}
                className="team-carousel-grid"
                style={{
                  minWidth: '100%',
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '12px 6px',
                }}
              >
                {pageAgents.map((a) => (
                  <div
                    key={a.id}
                    className="portal-agent-card"
                  >
                    <div className="portal-agent-avatar-wrap">
                      {a.avatar_url ? (
                        <img src={assetUrl(a.avatar_url)} alt={a.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <Icon name="user" size={36} style={{ color: 'var(--purple)' }} />
                      )}
                    </div>

                    <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 2 }}>{a.name}</div>
                    <div style={{ color: 'var(--purple)', fontSize: 12.5, fontWeight: 700, marginBottom: 12 }}>
                      {a.title || 'Senior Real Estate Advisor'}
                    </div>

                    <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 16 }}>
                      {a.active_listings || 0} active listings
                    </div>

                    <div style={{ display: 'flex', gap: 8, marginTop: 'auto', width: '100%' }}>
                      {a.phone && (
                        <a
                          href={`https://wa.me/${a.phone.replace(/[^0-9]/g, '')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-ghost btn-sm"
                          style={{ flex: 1, color: '#16a34a', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
                        >
                          <Icon name="messageCircle" size={14} /> WhatsApp
                        </a>
                      )}
                      {a.email && (
                        <a
                          href={`mailto:${a.email}`}
                          className="btn btn-ghost btn-sm"
                          style={{ flex: 1, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
                        >
                          <Icon name="mail" size={14} /> Email
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>

          {/* Pagination Controls & Auto-Scroll Loop Indicators */}
          {teamPages.length > 1 && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                gap: 14,
                marginTop: 34,
              }}
            >
              <button
                type="button"
                onClick={() => setTeamPage((prev) => (prev - 1 + teamPages.length) % teamPages.length)}
                aria-label="Previous team slide"
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  width: 38,
                  height: 38,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#475569',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                  transition: 'all 0.2s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = '#5c6b8c';
                  e.currentTarget.style.color = '#ffffff';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = '#ffffff';
                  e.currentTarget.style.color = '#475569';
                }}
              >
                <Icon name="chevronLeft" size={16} />
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {teamPages.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setTeamPage(idx)}
                    aria-label={`Slide ${idx + 1}`}
                    style={{
                      width: teamPage === idx ? 28 : 10,
                      height: 10,
                      borderRadius: 5,
                      background: teamPage === idx ? '#5c6b8c' : '#cbd5e1',
                      border: 'none',
                      cursor: 'pointer',
                      transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                      padding: 0,
                    }}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={() => setTeamPage((prev) => (prev + 1) % teamPages.length)}
                aria-label="Next team slide"
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  width: 38,
                  height: 38,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#475569',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                  transition: 'all 0.2s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = '#5c6b8c';
                  e.currentTarget.style.color = '#ffffff';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = '#ffffff';
                  e.currentTarget.style.color = '#475569';
                }}
              >
                <Icon name="chevronRight" size={16} />
              </button>
            </div>
          )}
        </div>
      </section>
      )}

      {/* ── About NATSTONE HOMES ─────────────────────────────────── */}
      {config?.about?.enabled !== false && (
        <section
          id="about"
          className="portal-about-section"
          style={config?.about?.background_image_url ? {
            backgroundImage: `linear-gradient(rgba(255,255,255,0.92), rgba(255,255,255,0.92)), url('${config.about.background_image_url}')`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          } : undefined}
        >
          <div className="portal-about-grid">
            <div>
              <div style={{ color: 'var(--purple)', fontWeight: 800, fontSize: 12, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                {config?.about?.label || ('About ' + (config?.company_name || 'propertee'))}
              </div>
              <h2 style={{ fontSize: 34, fontWeight: 800, margin: '8px 0 16px', lineHeight: 1.25 }}>
                {config?.about?.heading || 'Dedicated to Building Long-Term Real Estate Value'}
              </h2>
              <p style={{ color: '#555', fontSize: 15, lineHeight: 1.7, marginBottom: 18 }}>
                {config?.about?.body_text || (config?.company_name ? `At ${config.company_name}, we believe every property decision is an important milestone. Our firm combines local neighborhood expertise, cutting-edge market analytics, and customer-first advisory services to help you find, purchase, lease, or manage real estate smoothly.` : 'At propertee, we believe every property decision is an important milestone. Our firm combines local neighborhood expertise, cutting-edge market analytics, and customer-first advisory services to help you find, purchase, lease, or manage real estate smoothly.')}
              </p>
              <div className="portal-about-badges-grid">
                <div style={{ background: '#f9f8fd', padding: 16, borderRadius: 14 }}>
                  <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Icon name="checkCircle" size={16} style={{ color: '#10b981', flexShrink: 0 }} />
                    <span>100% Vetted Listings</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>
                    Every property title and amenity is verified prior to marketing.
                  </div>
                </div>
                <div style={{ background: '#f9f8fd', padding: 16, borderRadius: 14 }}>
                  <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Icon name="checkCircle" size={16} style={{ color: '#10b981', flexShrink: 0 }} />
                    <span>Seamless Closings</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>
                    In-house contract generation, negotiation, and handover support.
                  </div>
                </div>
              </div>
            </div>

            <div style={{ position: 'relative' }}>
              <div
                style={{
                  borderRadius: 24,
                  overflow: 'hidden',
                  boxShadow: 'var(--shadow-lg)',
                  border: '4px solid #fff',
                }}
              >
                <img
                  src={config?.about?.image_url || "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=900&q=80"}
                  alt={config?.company_name ? `${config.company_name} Architecture` : "propertee Architecture"}
                  style={{ width: '100%', height: 380, objectFit: 'cover' }}
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Testimonials & Verified Reviews (Reference Design) ── */}
      <TestimonialsSection config={config} />

      {/* ── Contact & Inquiry Form ───────────────────────────────── */}
      {config?.contact_section?.enabled !== false && (
        <section id="contact" style={{ maxWidth: 1000, margin: '80px auto', padding: '0 24px' }}>
          <div
            style={{
              background: config?.contact_section?.background_image_url
                ? `linear-gradient(rgba(255,255,255,0.94), rgba(255,255,255,0.94)), url('${config.contact_section.background_image_url}') center/cover no-repeat`
                : '#ffffff',
              borderRadius: 24,
              padding: 40,
              border: '1px solid var(--line)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div style={{ textAlign: 'center', marginBottom: 30 }}>
              <div style={{ color: 'var(--purple)', fontWeight: 800, fontSize: 12, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                {config?.contact_section?.subheading || 'Connect with Our Advisors'}
              </div>
              <h2 style={{ fontSize: 30, fontWeight: 800, margin: '6px 0 8px' }}>
                {config?.contact_section?.heading || 'Send Us a Message'}
              </h2>
              <p style={{ color: 'var(--muted)', fontSize: 14 }}>
                {config?.contact_section?.description || 'Looking to buy, rent, or list your property? Complete the form below and an agent will follow up today.'}
              </p>
            </div>

            <form onSubmit={handleInquirySubmit} className="portal-contact-form-grid">
              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>Full Name *</label>
                <input
                  required
                  placeholder="e.g. Alexander Stone"
                  value={inquiryForm.name}
                  onChange={(e) => setInquiryForm({ ...inquiryForm, name: e.target.value })}
                  style={{ width: '100%', padding: '12px', borderRadius: 10, border: '1px solid #e2dfec', fontSize: 13.5, boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>Phone Number</label>
                <input
                  placeholder="+1 (555) 000-0000"
                  value={inquiryForm.phone}
                  onChange={(e) => setInquiryForm({ ...inquiryForm, phone: e.target.value })}
                  style={{ width: '100%', padding: '12px', borderRadius: 10, border: '1px solid #e2dfec', fontSize: 13.5, boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>Email Address</label>
                <input
                  type="email"
                  placeholder="alexander@example.com"
                  value={inquiryForm.email}
                  onChange={(e) => setInquiryForm({ ...inquiryForm, email: e.target.value })}
                  style={{ width: '100%', padding: '12px', borderRadius: 10, border: '1px solid #e2dfec', fontSize: 13.5, boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>How can we help you?</label>
                <textarea
                  rows={4}
                  placeholder="Tell us about the property type, budget, or timeframe you have in mind…"
                  value={inquiryForm.message}
                  onChange={(e) => setInquiryForm({ ...inquiryForm, message: e.target.value })}
                  style={{ width: '100%', padding: '12px', borderRadius: 10, border: '1px solid #e2dfec', fontSize: 13.5, boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ gridColumn: '1 / -1', textAlign: 'center', marginTop: 8 }}>
                <Button variant="primary" type="submit" disabled={submittingInquiry} style={{ padding: '12px 36px', fontSize: 14 }}>
                  {submittingInquiry ? 'Sending…' : 'Submit Inquiry'}
                </Button>
              </div>
            </form>
          </div>
        </section>
      )}

      {/* ── Public Property Details Modal ──────────────────────── */}
      {selectedProp && (
        <Modal
          title={selectedProp.title}
          onClose={() => setSelectedProp(null)}
          size="lg"
          footer={
            <>
              <Button variant="ghost" onClick={() => setSelectedProp(null)}>
                Close
              </Button>
              <Button
                variant="primary"
                icon="mail"
                onClick={() => {
                  setInquiryModalProp(selectedProp);
                }}
              >
                Schedule Viewing / Inquire
              </Button>
            </>
          }
        >
          <div>
            {/* Main Gallery Viewer */}
            {selectedProp.photos?.length > 0 ? (
              <div style={{ marginBottom: 20 }}>
                <div style={{ borderRadius: 14, overflow: 'hidden', height: 320, background: '#eeeafc', marginBottom: 10 }}>
                  <img
                    src={assetUrl(selectedProp.photos[activePhotoIdx]?.url || selectedProp.cover)}
                    alt={selectedProp.title}
                    width="600"
                    height="320"
                    loading="eager"
                    decoding="async"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', aspectRatio: '600/320' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
                  {selectedProp.photos.map((ph, idx) => (
                    <img
                      key={ph.id}
                      src={assetUrl(ph.thumbnail_url || ph.variants?.thumbnail?.url || ph.url)}
                      alt=""
                      width="70"
                      height="50"
                      loading="lazy"
                      decoding="async"
                      onClick={() => setActivePhotoIdx(idx)}
                      style={{
                        width: 70,
                        height: 50,
                        borderRadius: 8,
                        objectFit: 'cover',
                        cursor: 'pointer',
                        border: activePhotoIdx === idx ? '2px solid var(--purple)' : '2px solid transparent',
                      }}
                    />
                  ))}
                </div>
              </div>
            ) : selectedProp.cover ? (
              <div style={{ borderRadius: 14, overflow: 'hidden', height: 280, background: '#eeeafc', marginBottom: 20 }}>
                <img
                  src={assetUrl(selectedProp.cover)}
                  alt={selectedProp.title}
                  width="600"
                  height="280"
                  loading="eager"
                  decoding="async"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', aspectRatio: '600/280' }}
                />
              </div>
            ) : null}

            {/* Price & Badges */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
              <div>
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <Badge status={selectedProp.status} />
                  <Badge status={selectedProp.listing_type === 'rent' ? 'rented' : 'available'}>
                    {selectedProp.listing_type === 'rent' ? 'For Rent' : 'For Sale'}
                  </Badge>
                  <span className="badge">{fmtLabel(selectedProp.type)}</span>
                </div>
                <div style={{ color: 'var(--muted)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Icon name="pin" size={14} /> {selectedProp.location || selectedProp.address}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--purple)' }}>
                  {money(selectedProp.price, { fromCurrency: selectedProp.currency, showOriginal: true })}
                  {selectedProp.listing_type === 'rent' ? '/mo' : ''}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>REF: {selectedProp.ref_code}</div>
              </div>
            </div>

            {/* Specs Grid */}
            <div className="portal-modal-specs-grid">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="bed" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                <span className="muted">Bedrooms:</span> <strong>{num(selectedProp.bedrooms)}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="bath" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                <span className="muted">Bathrooms:</span> <strong>{num(selectedProp.bathrooms)}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="ruler" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                <span className="muted">Size:</span> <strong>{selectedProp.size_sqft ? `${num(selectedProp.size_sqft)} sqft` : '—'}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="calendar" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                <span className="muted">Year Built:</span> <strong>{selectedProp.year_built ?? '—'}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="building" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                <span className="muted">Floor:</span> <strong>{selectedProp.floor ?? '—'}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="checkCircle" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                <span className="muted">Parking:</span> <strong>{num(selectedProp.parking)} spaces</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="home" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                <span className="muted">Furnished:</span> <strong>{selectedProp.furnished ? 'Yes' : 'No'}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="tag" size={14} style={{ color: 'var(--purple, #7c3aed)' }} />
                <span className="muted">Property ID:</span> <strong>#{selectedProp.id}</strong>
              </div>
            </div>

            {/* Description */}
            {selectedProp.description && (
              <div style={{ marginBottom: 20 }}>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 6 }}>Description</div>
                <p style={{ fontSize: 13.5, color: '#444', lineHeight: 1.7, margin: 0 }}>{selectedProp.description}</p>
              </div>
            )}

            {/* Features */}
            {selectedProp.features?.length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 8 }}>Features &amp; Amenities</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {selectedProp.features.map((f) => (
                    <span key={f} className="tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Icon name="check" size={12} style={{ color: '#10b981' }} />
                      <span>{f}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Assigned Agent Contact Card */}
            {selectedProp.agent_name && (
              <div className="portal-modal-agent-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 14,
                      background: 'var(--purple)',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                    }}
                  >
                    {selectedProp.agent_name.charAt(0)}
                  </div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14 }}>{selectedProp.agent_name}</div>
                    <div className="muted" style={{ fontSize: 12 }}>{selectedProp.agency_name || 'propertee'} Advisor</div>
                  </div>
                </div>

                {selectedProp.agent_phone && (
                  <a
                    href={`https://wa.me/${selectedProp.agent_phone.replace(/[^0-9]/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-ghost btn-sm"
                    style={{ color: '#16a34a', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <Icon name="messageCircle" size={15} /> Chat on WhatsApp
                  </a>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* ── Direct Inquiry Modal ───────────────────────────────── */}
      {inquiryModalProp && (
        <Modal
          title={`Inquire: ${inquiryModalProp.title}`}
          onClose={() => setInquiryModalProp(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setInquiryModalProp(null)}>
                Cancel
              </Button>
              <Button variant="primary" icon="send" onClick={handleInquirySubmit} disabled={submittingInquiry}>
                {submittingInquiry ? 'Submitting…' : 'Submit Inquiry'}
              </Button>
            </>
          }
        >
          <div style={{ background: '#f8f7fd', padding: 12, borderRadius: 12, marginBottom: 16, fontSize: 13 }}>
            <div>
              <strong>Property:</strong> {inquiryModalProp.title} ({inquiryModalProp.ref_code})
            </div>
            {inquiryModalProp.price && (
              <div style={{ color: 'var(--purple)', fontWeight: 800, marginTop: 2 }}>
                {money(inquiryModalProp.price)}
                {inquiryModalProp.listing_type === 'rent' ? '/mo' : ''}
              </div>
            )}
          </div>

          <div className="form-grid">
            <div className="field full">
              <label>Your Name *</label>
              <input
                required
                value={inquiryForm.name}
                onChange={(e) => setInquiryForm({ ...inquiryForm, name: e.target.value })}
                placeholder="Full Name"
              />
            </div>
            <div className="field">
              <label>Phone Number</label>
              <input
                value={inquiryForm.phone}
                onChange={(e) => setInquiryForm({ ...inquiryForm, phone: e.target.value })}
                placeholder="+1 (555) 000-0000"
              />
            </div>
            <div className="field">
              <label>Email Address</label>
              <input
                type="email"
                value={inquiryForm.email}
                onChange={(e) => setInquiryForm({ ...inquiryForm, email: e.target.value })}
                placeholder="you@example.com"
              />
            </div>
            <div className="field full">
              <label>Message or Viewing Date Request</label>
              <textarea
                rows={3}
                value={inquiryForm.message}
                onChange={(e) => setInquiryForm({ ...inquiryForm, message: e.target.value })}
                placeholder="I would like to arrange a viewing or receive additional details on this property…"
              />
            </div>
          </div>
        </Modal>
      )}

      {/* ── Public Development 360° Project Modal ──────────────────────── */}
      {selectedPublicProject && (
        <Modal
          title={selectedPublicProject.name}
          onClose={() => {
            setSelectedPublicProject(null);
            setProjectDetailData(null);
          }}
          size="xl"
          footer={
            <Button
              variant="ghost"
              onClick={() => {
                setSelectedPublicProject(null);
                setProjectDetailData(null);
              }}
            >
              Close Presentation
            </Button>
          }
        >
          {loadingProjectDetail || !projectDetailData ? (
            <PageLoading message="Loading development project master plan, units, and updates…" />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              {/* Project Hero Header Banner */}
              <div
                style={{
                  position: 'relative',
                  borderRadius: 16,
                  overflow: 'hidden',
                  minHeight: 220,
                  background: 'linear-gradient(135deg, #181528 0%, #2e1065 100%)',
                  padding: 24,
                  color: '#fff',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                {selectedPublicProject.cover_image && (
                  <img
                    src={assetUrl(selectedPublicProject.cover_image)}
                    alt={selectedPublicProject.name}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      opacity: 0.25,
                    }}
                  />
                )}
                <div style={{ position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                      <span
                        style={{
                          background: 'rgba(255,255,255,0.18)',
                          backdropFilter: 'blur(8px)',
                          padding: '4px 10px',
                          borderRadius: 20,
                          fontSize: 11,
                          fontWeight: 800,
                          textTransform: 'uppercase',
                        }}
                      >
                        {fmtLabel(projectDetailData.project?.status || selectedPublicProject.status)}
                      </span>
                      {selectedPublicProject.project_type && (
                        <span
                          style={{
                            background: 'rgba(255,255,255,0.18)',
                            backdropFilter: 'blur(8px)',
                            padding: '4px 10px',
                            borderRadius: 20,
                            fontSize: 11,
                            fontWeight: 700,
                          }}
                        >
                          {fmtLabel(selectedPublicProject.project_type)}
                        </span>
                      )}
                    </div>
                    <h2 style={{ fontSize: 26, fontWeight: 800, margin: '0 0 6px', color: '#fff' }}>
                      {projectDetailData.project?.name || selectedPublicProject.name}
                    </h2>
                    <div style={{ fontSize: 13.5, color: 'rgba(255,255,255,0.85)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Icon name="mapPin" size={15} />
                      {projectDetailData.project?.address || projectDetailData.project?.location || 'Premium Development District'}
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'rgba(255,255,255,0.7)', fontWeight: 700 }}>Starting Price</div>
                    <div style={{ fontSize: 24, fontWeight: 800, color: '#38bdf8' }}>
                      {projectDetailData.project?.starting_price ? money(projectDetailData.project.starting_price) : 'Price on Application'}
                    </div>
                  </div>
                </div>

                {/* Construction Progress Bar */}
                <div
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    background: 'rgba(0,0,0,0.45)',
                    backdropFilter: 'blur(8px)',
                    padding: '14px 18px',
                    borderRadius: 12,
                    marginTop: 20,
                    border: '1px solid rgba(255,255,255,0.15)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700 }}>
                      <Icon name="activity" size={15} style={{ color: '#38bdf8' }} />
                      Verified Construction Progress
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: '#38bdf8' }}>
                      {projectDetailData.project?.construction_progress || selectedPublicProject.construction_progress || 0}% Complete
                    </div>
                  </div>
                  <div style={{ height: 10, background: 'rgba(255,255,255,0.2)', borderRadius: 5, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.min(100, Math.max(0, Number(projectDetailData.project?.construction_progress || selectedPublicProject.construction_progress || 0)))}%`,
                        height: '100%',
                        background: 'linear-gradient(90deg, #38bdf8 0%, #818cf8 50%, #c084fc 100%)',
                        borderRadius: 5,
                        transition: 'width 0.5s ease',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Modal Tabs Navigation */}
              <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--line)', paddingBottom: 10, overflowX: 'auto' }}>
                {[
                  { id: 'units', label: `Units & Floor Plans (${projectDetailData.units?.length || 0})`, icon: 'grid' },
                  { id: 'updates', label: `Construction Log (${projectDetailData.updates?.length || 0})`, icon: 'clock' },
                  { id: 'plans', label: `Payment Schedules (${projectDetailData.paymentPlans?.length || 0})`, icon: 'dollarSign' },
                  { id: 'overview', label: 'Master Plan & Amenities', icon: 'info' },
                ].map((t) => {
                  const active = projectModalTab === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setProjectModalTab(t.id)}
                      style={{
                        border: 'none',
                        background: active ? 'var(--purple)' : '#f1f5f9',
                        color: active ? '#fff' : '#475569',
                        fontWeight: 700,
                        fontSize: 13,
                        padding: '8px 16px',
                        borderRadius: 8,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        whiteSpace: 'nowrap',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <Icon name={t.icon} size={14} />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {/* Tab 1: Units Inventory */}
              {projectModalTab === 'units' && (
                <div>
                  {(!projectDetailData.units || projectDetailData.units.length === 0) ? (
                    <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--muted)', background: '#f8f7fd', borderRadius: 12 }}>
                      No units currently published for this development.
                    </div>
                  ) : (
                    <div style={{ overflowX: 'auto', border: '1px solid var(--line)', borderRadius: 12 }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                        <thead>
                          <tr style={{ background: '#f8f7fd', borderBottom: '1px solid var(--line)', textAlign: 'left', color: 'var(--muted)' }}>
                            <th style={{ padding: '10px 14px' }}>Unit / Code</th>
                            <th style={{ padding: '10px 14px' }}>Building &amp; Floor</th>
                            <th style={{ padding: '10px 14px' }}>Type &amp; Specs</th>
                            <th style={{ padding: '10px 14px' }}>Size (sqft)</th>
                            <th style={{ padding: '10px 14px' }}>Price</th>
                            <th style={{ padding: '10px 14px' }}>Status</th>
                            <th style={{ padding: '10px 14px', textAlign: 'right' }}>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {projectDetailData.units.map((u) => {
                            const unitStatusColors = {
                              available: { bg: '#dcfce7', text: '#15803d' },
                              under_construction: { bg: '#e0e7ff', text: '#3730a3' },
                              reserved: { bg: '#fef3c7', text: '#92400e' },
                              sold: { bg: '#f1f5f9', text: '#64748b' },
                            };
                            const st = unitStatusColors[u.status] || { bg: '#f1f5f9', text: '#64748b' };
                            return (
                              <tr key={u.id} style={{ borderBottom: '1px solid #f1f0f7' }}>
                                <td style={{ padding: '12px 14px', fontWeight: 800, color: '#1e1b2e' }}>
                                  {u.unit_number ? `Unit ${u.unit_number}` : u.title}
                                  {u.ref_code && <span style={{ display: 'block', fontSize: 11, color: 'var(--muted)', fontWeight: 500 }}>{u.ref_code}</span>}
                                </td>
                                <td style={{ padding: '12px 14px', color: '#475569' }}>
                                  {u.building_name || 'Main Tower'}
                                  {u.floor !== null && u.floor !== undefined && <span style={{ display: 'block', fontSize: 11, color: 'var(--muted)' }}>Floor {u.floor}</span>}
                                </td>
                                <td style={{ padding: '12px 14px', color: '#475569' }}>
                                  <div style={{ fontWeight: 700 }}>{fmtLabel(u.unit_type || 'Apartment')}</div>
                                  <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                                    {u.bedrooms ? `${u.bedrooms} Bed` : ''} {u.bathrooms ? `• ${u.bathrooms} Bath` : ''}
                                  </div>
                                </td>
                                <td style={{ padding: '12px 14px', color: '#475569' }}>
                                  {u.size_sqft ? `${num(u.size_sqft)} sqft` : '—'}
                                </td>
                                <td style={{ padding: '12px 14px', fontWeight: 800, color: 'var(--purple)' }}>
                                  {u.price ? money(u.price) : 'On Request'}
                                </td>
                                <td style={{ padding: '12px 14px' }}>
                                  <span style={{ background: st.bg, color: st.text, fontSize: 11, fontWeight: 800, padding: '3px 8px', borderRadius: 12, textTransform: 'uppercase' }}>
                                    {fmtLabel(u.status)}
                                  </span>
                                </td>
                                <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                                  {u.status === 'available' ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setProjectInquiryForm((prev) => ({
                                          ...prev,
                                          unit_id: String(u.id),
                                          message: `Inquiring about Unit ${u.unit_number || u.ref_code} (${fmtLabel(u.unit_type || '')}, ${money(u.price)})`,
                                        }));
                                        const formEl = document.getElementById('project-inquiry-box');
                                        if (formEl) formEl.scrollIntoView({ behavior: 'smooth' });
                                      }}
                                      style={{
                                        border: '1px solid var(--purple)',
                                        background: '#fff',
                                        color: 'var(--purple)',
                                        padding: '5px 12px',
                                        borderRadius: 6,
                                        fontSize: 12,
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Inquire / Reserve
                                    </button>
                                  ) : (
                                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>Unavailable</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 2: Construction Updates */}
              {projectModalTab === 'updates' && (
                <div>
                  {(!projectDetailData.updates || projectDetailData.updates.length === 0) ? (
                    <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--muted)', background: '#f8f7fd', borderRadius: 12 }}>
                      No construction updates logged yet for this project.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      {projectDetailData.updates.map((up) => (
                        <div key={up.id} style={{ background: '#f8f7fd', borderRadius: 12, padding: 18, border: '1px solid #eeebf8' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                            <div style={{ fontWeight: 800, fontSize: 15, color: '#1e1b2e' }}>{up.title}</div>
                            <span style={{ background: '#e0e7ff', color: '#3730a3', fontSize: 12, fontWeight: 800, padding: '3px 10px', borderRadius: 12 }}>
                              {up.progress_percentage}% Reached
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
                            {up.update_date ? new Date(up.update_date).toLocaleDateString(undefined, { dateStyle: 'medium' }) : ''}
                          </div>
                          <p style={{ margin: 0, fontSize: 13.5, color: '#334155', lineHeight: 1.6 }}>{up.description}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 3: Payment Plans */}
              {projectModalTab === 'plans' && (
                <div>
                  {(!projectDetailData.paymentPlans || projectDetailData.paymentPlans.length === 0) ? (
                    <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--muted)', background: '#f8f7fd', borderRadius: 12 }}>
                      Flexible custom installment plans available upon inquiry with our sales advisor.
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 18 }}>
                      {projectDetailData.paymentPlans.map((plan) => (
                        <div key={plan.id} style={{ background: '#f8f7fd', border: '1px solid #e0def0', borderRadius: 14, padding: 20 }}>
                          <div style={{ fontWeight: 800, fontSize: 16, color: '#1e1b2e', marginBottom: 6 }}>{plan.name}</div>
                          {plan.description && <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '0 0 14px' }}>{plan.description}</p>}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: '#64748b' }}>Down Payment:</span>
                              <strong style={{ color: '#1e1b2e' }}>{plan.deposit_percentage}%</strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: '#64748b' }}>During Construction:</span>
                              <strong style={{ color: '#1e1b2e' }}>{plan.construction_percentage}%</strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: '#64748b' }}>On Handover:</span>
                              <strong style={{ color: '#1e1b2e' }}>{plan.handover_percentage}%</strong>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 4: Overview & Amenities */}
              {projectModalTab === 'overview' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  {projectDetailData.project?.description && (
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 8, color: '#1e1b2e' }}>Project Narrative</div>
                      <p style={{ fontSize: 13.5, color: '#334155', lineHeight: 1.7, margin: 0 }}>
                        {projectDetailData.project.description}
                      </p>
                    </div>
                  )}

                  {projectDetailData.project?.amenities && projectDetailData.project.amenities.length > 0 && (
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10, color: '#1e1b2e' }}>Amenities &amp; Features</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {projectDetailData.project.amenities.map((am, i) => (
                          <span
                            key={i}
                            style={{
                              background: '#f1f0fa',
                              color: '#3730a3',
                              fontSize: 12,
                              fontWeight: 700,
                              padding: '6px 12px',
                              borderRadius: 8,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <Icon name="check" size={13} style={{ color: '#10b981' }} />
                            <span>{am}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Lead Agent Card */}
                  {projectDetailData.project?.lead_agent_name && (
                    <div style={{ borderTop: '1px solid var(--line)', paddingTop: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{ width: 44, height: 44, borderRadius: 12, background: 'var(--purple)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>
                          {projectDetailData.project.lead_agent_name.charAt(0)}
                        </div>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: 14 }}>{projectDetailData.project.lead_agent_name}</div>
                          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Official Project Development Lead</div>
                        </div>
                      </div>
                      {projectDetailData.project.lead_agent_phone && (
                        <a
                          href={`https://wa.me/${projectDetailData.project.lead_agent_phone.replace(/[^0-9]/g, '')}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            background: '#16a34a',
                            color: '#fff',
                            padding: '8px 14px',
                            borderRadius: 8,
                            textDecoration: 'none',
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          <Icon name="messageCircle" size={14} /> WhatsApp Advisor
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Direct Project Inquiry & Reservation Form */}
              <div
                id="project-inquiry-box"
                style={{
                  marginTop: 10,
                  background: '#f8f7fd',
                  border: '1px solid #e0def0',
                  borderRadius: 14,
                  padding: 22,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <Icon name="send" size={18} style={{ color: 'var(--purple)' }} />
                  <h3 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: '#1e1b2e' }}>
                    Request Information or Private Presentation
                  </h3>
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '0 0 16px' }}>
                  Submit your details to receive full brochures, updated floor plans, and priority reservation terms from our sales advisory team.
                </p>

                <form onSubmit={handleProjectInquirySubmit}>
                  <div className="form-grid">
                    <div className="field">
                      <label>Selected / Interested Unit</label>
                      <select
                        value={projectInquiryForm.unit_id}
                        onChange={(e) => setProjectInquiryForm({ ...projectInquiryForm, unit_id: e.target.value })}
                      >
                        <option value="">General Project Interest (All Units)</option>
                        {projectDetailData.units
                          ?.filter((u) => u.status === 'available')
                          .map((u) => (
                            <option key={u.id} value={u.id}>
                              Unit {u.unit_number || u.ref_code} — {fmtLabel(u.unit_type || 'Apartment')} ({money(u.price)})
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>Your Full Name *</label>
                      <input
                        required
                        value={projectInquiryForm.name}
                        onChange={(e) => setProjectInquiryForm({ ...projectInquiryForm, name: e.target.value })}
                        placeholder="e.g. Alexander Vance"
                      />
                    </div>
                    <div className="field">
                      <label>Email Address</label>
                      <input
                        type="email"
                        value={projectInquiryForm.email}
                        onChange={(e) => setProjectInquiryForm({ ...projectInquiryForm, email: e.target.value })}
                        placeholder="alexander@example.com"
                      />
                    </div>
                    <div className="field">
                      <label>Phone Number *</label>
                      <input
                        required
                        value={projectInquiryForm.phone}
                        onChange={(e) => setProjectInquiryForm({ ...projectInquiryForm, phone: e.target.value })}
                        placeholder="+1 (555) 234-5678"
                      />
                    </div>
                    <div className="field full">
                      <label>Message / Specific Questions</label>
                      <textarea
                        rows={2}
                        value={projectInquiryForm.message}
                        onChange={(e) => setProjectInquiryForm({ ...projectInquiryForm, message: e.target.value })}
                        placeholder="I would like to receive the investment packet and payment milestone options…"
                      />
                    </div>
                  </div>
                  <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
                    <Button
                      type="submit"
                      variant="primary"
                      icon="send"
                      disabled={submittingProjectInquiry}
                    >
                      {submittingProjectInquiry ? 'Sending Inquiry…' : 'Submit Development Inquiry'}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </Modal>
      )}

      {/* ── Legal Disclosures Modal (Privacy Policy, Terms of Service, Fair Housing) ── */}
      {legalModal && (
        <Modal
          title={
            legalModal === 'privacy'
              ? 'Privacy Policy & Data Protection'
              : legalModal === 'terms'
              ? 'Terms of Service & Advisory Representation'
              : 'Equal Housing Opportunity & Fair Housing Pledge'
          }
          onClose={() => setLegalModal(null)}
          size="md"
          footer={
            <Button variant="primary" onClick={() => setLegalModal(null)}>
              Understood
            </Button>
          }
        >
          {legalModal === 'privacy' && (
            <div style={{ fontSize: 13.5, lineHeight: 1.7, color: '#334155' }}>
              <h4 style={{ margin: '0 0 8px', fontWeight: 700, color: '#1e293b' }}>
                Commitment to Client Privacy &amp; Data Security
              </h4>
              <p style={{ margin: '0 0 14px' }}>
                propertee is dedicated to safeguarding the personal, financial, and contractual confidentiality of property buyers, sellers, landlords, and tenants.
              </p>
              <h4 style={{ margin: '14px 0 8px', fontWeight: 700, color: '#1e293b' }}>Information We Collect</h4>
              <p style={{ margin: '0 0 14px' }}>
                When you submit an inquiry, book a private tour, or engage an advisor, we collect your contact information (name, email, phone number) and property preferences solely to facilitate advisory services, escrow discussions, and inspection bookings.
              </p>
              <h4 style={{ margin: '14px 0 8px', fontWeight: 700, color: '#1e293b' }}>Client Confidentiality &amp; Zero Selling</h4>
              <p style={{ margin: '0 0 14px' }}>
                Inquiries are encrypted and handled directly by our licensed advisory team. We do not sell, rent, or trade your personal information to third-party telemarketers or advertisers.
              </p>
            </div>
          )}

          {legalModal === 'terms' && (
            <div style={{ fontSize: 13.5, lineHeight: 1.7, color: '#334155' }}>
              <h4 style={{ margin: '0 0 8px', fontWeight: 700, color: '#1e293b' }}>Terms of Service</h4>
              <p style={{ margin: '0 0 14px' }}>
                By accessing the propertee portal and property listings, you agree to these Terms of Service and all applicable local and international real estate regulations.
              </p>
              <h4 style={{ margin: '14px 0 8px', fontWeight: 700, color: '#1e293b' }}>Listing Information &amp; Accuracy</h4>
              <p style={{ margin: '0 0 14px' }}>
                Property specifications, pricing, architectural floor plans, and availability are verified directly with master developers and our property specialists. All offerings remain subject to prior sale, lease, or price modification without prior notice. Buyers and tenants are encouraged to conduct independent physical surveys and legal title verifications.
              </p>
              <h4 style={{ margin: '14px 0 8px', fontWeight: 700, color: '#1e293b' }}>Advisory &amp; Agency Representation</h4>
              <p style={{ margin: '0 0 14px' }}>
                Submitting an inquiry through this portal facilitates communication with a licensed advisor. Official broker-client fiduciary representation is established through formal written agreements in accordance with statutory licensing bodies.
              </p>
            </div>
          )}

          {legalModal === 'fair_housing' && (
            <div style={{ fontSize: 13.5, lineHeight: 1.7, color: '#334155' }}>
              <h4 style={{ margin: '0 0 8px', fontWeight: 700, color: '#1e293b' }}>Equal Housing Opportunity</h4>
              <p style={{ margin: '0 0 14px' }}>
                propertee conducts business in full compliance with the Fair Housing Act and international equal opportunity housing covenants.
              </p>
              <p style={{ margin: '0 0 14px' }}>
                We do not discriminate against any prospective client on the basis of race, color, religion, sex, handicap, familial status, elderliness, or national origin in the marketing, sale, rental, lease, or financing of real estate.
              </p>
              <h4 style={{ margin: '14px 0 8px', fontWeight: 700, color: '#1e293b' }}>Our Fair Housing Pledge</h4>
              <p style={{ margin: '0 0 14px' }}>
                Every prospective buyer, tenant, and investor has the right to choose their home without impediment and is entitled to identical fiduciary diligence, professional respect, and uncompromised market transparency from all our licensed brokers and agents.
              </p>
            </div>
          )}
        </Modal>
      )}

      {/* ── Professional Standardized Footer ─────────────────────── */}
      <footer
        style={{
          background: config?.footer?.background_image_url
            ? `linear-gradient(rgba(24, 21, 40, 0.94), rgba(24, 21, 40, 0.94)), url('${config.footer.background_image_url}') center/cover no-repeat`
            : (config?.footer?.background_color || '#181528'),
          color: '#fff',
          padding: '64px 24px 32px',
        }}
      >
        <div
          className="portal-footer-grid"
          style={{
            maxWidth: 1240,
            margin: '0 auto',
            paddingBottom: 40,
            borderBottom: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          {/* Column 1: Brand, Identity & Accreditations */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <img
                src={getSafeLogo(config?.footer?.logo_url, config?.nav?.logo_url || config?.branding?.logoUrl)}
                alt={config?.nav?.brand_text || (config?.company_name || "propertee")}
                width="40"
                height="40"
                loading="lazy"
                decoding="async"
                onError={(e) => { e.currentTarget.src = '/logo.png'; }}
                style={{ height: 40, width: 40, objectFit: 'contain' }}
              />
              <div>
                <div style={{ fontWeight: 800, fontSize: 18, letterSpacing: '-0.02em', color: '#fff' }}>
                  {config?.nav?.brand_text || (config?.company_name || "propertee")}
                </div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', letterSpacing: '0.04em', textTransform: 'uppercase', fontWeight: 600 }}>
                  Real Estate &amp; Advisory
                </div>
              </div>
            </div>

            <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13.5, lineHeight: 1.7, maxWidth: 360, marginBottom: 16 }}>
              {config?.footer?.tagline || (config?.company_name
                ? `${config.company_name} is a premier real estate brokerage and advisory firm connecting buyers, investors, and clients with vetted properties and institutional excellence.`
                : 'propertee is a premier real estate brokerage and advisory firm connecting buyers, investors, and clients with vetted properties and institutional excellence.')}
            </p>

            {/* Verified Brokerage Badge */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                borderRadius: 20,
                padding: '6px 14px',
                fontSize: 12,
                color: 'rgba(255, 255, 255, 0.85)',
                marginBottom: 20,
              }}
            >
              <Icon name="checkCircle" size={14} style={{ color: '#10b981', flexShrink: 0 }} />
              <span>Licensed Brokerage &amp; Multi-Tenant CRM</span>
            </div>

            {/* Social Media Channels */}
            <div>
              <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'rgba(255,255,255,0.45)', marginBottom: 8, fontWeight: 700 }}>
                Connect With Us
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                {socialLinks.map((s) => {
                  const platformKey = (s.platform || '').toLowerCase();
                  return (
                    <a
                      key={s.platform || s.url}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`portal-social-btn ${platformKey}`}
                      aria-label={`Visit our ${s.name || platformKey} page`}
                      title={`Follow ${config?.nav?.brand_text || (config?.company_name || "propertee")} on ${s.name || platformKey}`}
                    >
                      <Icon name={platformKey} size={16} />
                    </a>
                  );
                })}
              </div>
            </div>
          </div>

          {config?.footer?.columns && Array.isArray(config.footer.columns) && config.footer.columns.length > 0 ? (
            config.footer.columns.map((col, idx) => (
              <div key={idx}>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 16, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{col.heading}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 11, fontSize: 13.5 }}>
                  {(col.links || []).map((link, lidx) => (
                    <a
                      key={lidx}
                      href={link.href}
                      className="portal-footer-link"
                    >
                      {link.label}
                    </a>
                  ))}
                </div>
              </div>
            ))
          ) : (
            <>
              {/* Column 2: Discover & Properties */}
              <div>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 16, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Discover Properties
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 11, fontSize: 13.5 }}>
                  <a href="#featured" className="portal-footer-link" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Icon name="star" size={12} style={{ color: '#f59e0b', fill: 'currentColor' }} />
                    <span>Featured Listings</span>
                  </a>
                  <a href="#properties" className="portal-footer-link">
                    All Available Properties
                  </a>
                  <a href="#developments" className="portal-footer-link">
                    New Off-Plan Developments
                  </a>
                  <button
                    type="button"
                    onClick={() => handleFilterPropertyType('house')}
                    className="portal-footer-link"
                  >
                    Houses &amp; Luxury Estates
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFilterPropertyType('apartment')}
                    className="portal-footer-link"
                  >
                    Apartments &amp; Penthouses
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFilterPropertyType('commercial')}
                    className="portal-footer-link"
                  >
                    Commercial &amp; Office Spaces
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFilterPropertyType('land')}
                    className="portal-footer-link"
                  >
                    Prime Land &amp; Plots
                  </button>
                </div>
              </div>

              {/* Column 3: Platform & Company */}
              <div>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 16, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Platform &amp; Services
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 11, fontSize: 13.5 }}>
                  <a href="#about" className="portal-footer-link">
                    About propertee
                  </a>
                  <a href="#services" className="portal-footer-link">
                    Advisory &amp; Services
                  </a>
                  <a href="#agents" className="portal-footer-link">
                    Licensed Advisors &amp; Team
                  </a>
                  <a href="#testimonials" className="portal-footer-link">
                    Client Reviews &amp; Ratings
                  </a>
                  <button
                    type="button"
                    onClick={handleContactClick}
                    className="portal-footer-link"
                  >
                    Book Private Consultation
                  </button>
                  <a
                    href="/login"
                    className="portal-footer-link"
                    style={{ color: '#a78bfa', fontWeight: 600 }}
                  >
                    CRM Staff Portal →
                  </a>
                </div>
              </div>
            </>
          )}

          {/* Column 4: Headquarters & Direct Contact */}
          <div>
            <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 16, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Headquarters &amp; Inquiries
            </div>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.75)', lineHeight: 1.8, marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 8 }}>
                <Icon name="pin" size={15} style={{ color: '#a78bfa', marginTop: 3, flexShrink: 0 }} />
                <span style={{ color: 'rgba(255,255,255,0.85)' }}>{agencyLocation.address || '1 Market Street, Downtown'}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <Icon name="phone" size={14} style={{ color: '#a78bfa', flexShrink: 0 }} />
                <a
                  href={`tel:${(agencyLocation.phone || '+1 (202) 555-0100').replace(/[^+\d]/g, '')}`}
                  style={{ color: 'rgba(255,255,255,0.85)', textDecoration: 'none' }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = '#fff')}
                  onMouseLeave={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.85)')}
                >
                  {agencyLocation.phone || '+1 (202) 555-0100'}
                </a>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <Icon name="mail" size={14} style={{ color: '#a78bfa', flexShrink: 0 }} />
                <a
                  href={`mailto:${agencyLocation.email || 'contact@propertee.com'}`}
                  style={{ color: 'rgba(255,255,255,0.85)', textDecoration: 'none' }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = '#fff')}
                  onMouseLeave={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.85)')}
                >
                  {agencyLocation.email || 'contact@propertee.com'}
                </a>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <Icon name="clock" size={14} style={{ color: '#a78bfa', flexShrink: 0 }} />
                <span>{agencyLocation.hours || 'Mon – Sat: 8:30 AM – 6:00 PM'}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleContactClick}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                background: 'linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '8px 16px',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
                marginBottom: 14,
                boxShadow: '0 4px 12px rgba(124, 58, 237, 0.25)',
                transition: 'opacity 0.2s, transform 0.2s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.opacity = '0.92';
                e.currentTarget.style.transform = 'translateY(-1px)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.opacity = '1';
                e.currentTarget.style.transform = 'translateY(0)';
              }}
            >
              <Icon name="mail" size={14} />
              <span>Send Us an Inquiry</span>
            </button>

            {agencyLocation.show_map !== false && (
              <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.15)', height: 130 }}>
                <LeafletMap
                  markers={[
                    {
                      lat: Number(agencyLocation.latitude) || 38.9072,
                      lng: Number(agencyLocation.longitude) || -77.0369,
                      title: agencyLocation.name || 'propertee HQ',
                      sub: agencyLocation.address || '1 Market Street, Downtown',
                    },
                  ]}
                  center={[
                    Number(agencyLocation.latitude) || 38.9072,
                    Number(agencyLocation.longitude) || -77.0369,
                  ]}
                  zoom={14}
                  height={130}
                />
              </div>
            )}
          </div>
        </div>

        {/* Sub-footer Bottom Bar */}
        <div
          style={{
            maxWidth: 1240,
            margin: '28px auto 0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 16,
            fontSize: 12.5,
            color: 'rgba(255,255,255,0.6)',
          }}
        >
          <div>
            <div>{config?.footer?.copyright_text || `© ${new Date().getFullYear()} ${config?.company_name || 'propertee'}. All rights reserved.`}</div>
            <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)', marginTop: 3 }}>
              Equal Housing Opportunity. Verified Real Estate Brokerage.
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
            <a
              href="/privacy"
              style={{
                color: 'rgba(255,255,255,0.7)',
                fontSize: 12.5,
                textDecoration: 'underline',
                textUnderlineOffset: 3,
                transition: 'color 0.18s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#fff')}
              onMouseLeave={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.7)')}
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              style={{
                color: 'rgba(255,255,255,0.7)',
                fontSize: 12.5,
                textDecoration: 'underline',
                textUnderlineOffset: 3,
                transition: 'color 0.18s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#fff')}
              onMouseLeave={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.7)')}
            >
              Terms of Service
            </a>
            <a
              href="/fair-housing"
              style={{
                color: 'rgba(255,255,255,0.7)',
                fontSize: 12.5,
                textDecoration: 'underline',
                textUnderlineOffset: 3,
                transition: 'color 0.18s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#fff')}
              onMouseLeave={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.7)')}
            >
              Fair Housing Pledge
            </a>

            <a
              href={user ? '/dashboard' : '/login'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 14px',
                borderRadius: 20,
                background: 'rgba(255, 255, 255, 0.08)',
                border: '1px solid rgba(255, 255, 255, 0.16)',
                color: 'rgba(255, 255, 255, 0.9)',
                textDecoration: 'none',
                fontSize: 12,
                fontWeight: 600,
                transition: 'all 0.2s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.16)';
                e.currentTarget.style.color = '#fff';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)';
                e.currentTarget.style.color = 'rgba(255, 255, 255, 0.9)';
              }}
            >
              <Icon name="lock" size={12} />
              <span>{user ? t('nav.crm_dashboard', {}, 'CRM Dashboard') : t('nav.login', {}, 'Login')}</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
