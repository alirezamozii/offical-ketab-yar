'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileJson,
  FileUp,
  Languages,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  UploadCloud,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  BOOK_COVER_PRESETS,
  buildSmartSlug,
  findDuplicateAuthor,
  findDuplicateBook,
} from '@/lib/admin-automation'
import { formatFaNumber, stripJsonFences } from '@/lib/admin-helpers'
import { parseBilingualText, serializeBilingualText } from '@/lib/bilingual-text'
import { parsePageMeta } from '@/lib/reader/page-meta'
import {
  STANDARD_ERA_OPTIONS,
  buildUnifiedEraOptions,
  buildUnifiedNationalityOptions,
  matchStandardEra,
  resolveEraSelection,
} from '@/lib/literary-eras'
import {
  buildSmartFieldPrompt,
  clearOverridesForKeys,
  isFieldChecked,
  isFieldFilled,
  type FieldCheckOverrides,
  type SmartPromptFieldDef,
} from '@/lib/smart-field-prompt'
import { cn } from '@/lib/utils'
import {
  AUTHOR_ERAS,
  CEFR_LEVELS,
  joinCsvList,
  splitCsvList,
  type AdminAuthorRecord,
  type AdminBookRecord,
} from './admin-types'
import {
  listAuthorsAdminAction,
  listBooksAdminAction,
  saveAuthorAdminAction,
  saveBookWithAuthorAdminAction,
  toggleBookPublishAdminAction,
} from './cms-crud-actions'
import {
  getBookContentForEditingAction,
  importBookContentAction,
  importFullBookBundleAction,
  parseEpubFileAction,
} from './content-actions'
import { AdminImageUploader } from './AdminImageUploader'
import { EpubBatchStudio } from './EpubBatchStudio'
import { FieldPromptCheck } from './FieldPromptCheck'
import { GenreSelector } from './GenreSelector'
import { InlinePromptAssistant } from './InlinePromptAssistant'
import { SearchableSelect, type SearchableOption } from './SearchableSelect'
import { ZlibSearchPanel } from './ZlibSearchPanel'
import { GeminiQueuePanel } from './GeminiQueuePanel'

export interface AdminBookWizardProps {
  authors: AdminAuthorRecord[]
  allBooks?: AdminBookRecord[]
  editingBook?: AdminBookRecord | null
  initialStep?: 1 | 2 | 3
  initialEpubData?: any | null
  onEpubParsed?: (epubData: any | null) => void
  onCancel: () => void
  onSaved: (result: { book: AdminBookRecord; author?: AdminAuthorRecord }) => void
  onRefreshAfterImport?: (bookSlug?: string) => Promise<void> | void
  onOpenTranslateStudio?: (bookSlug: string) => void
  onOpenReaderEditor: (bookSlug: string) => void
}

type WizardStep = 1 | 2 | 3
type AuthorTab = 'fa' | 'en'

const STEPS: Array<{ id: WizardStep; title: string }> = [
  { id: 1, title: 'مشخصات' },
  { id: 2, title: 'محتوا و ترجمه' },
  { id: 3, title: 'انتشار' },
]

export const AdminBookWizard: React.FC<AdminBookWizardProps> = ({
  authors,
  allBooks = [],
  editingBook,
  initialStep = 1,
  initialEpubData = null,
  onEpubParsed,
  onCancel,
  onSaved,
  onRefreshAfterImport,
  onOpenReaderEditor,
}) => {
  const [step, setStep] = useState<WizardStep>(initialStep)
  const [step2Mode, setStep2Mode] = useState<'epub' | 'json'>('epub')
  const [loadingExistingContent, setLoadingExistingContent] = useState(false)
  const loadedContentSlugRef = useRef<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [parsingEpub, setParsingEpub] = useState(false)
  const [draggingEpub, setDraggingEpub] = useState(false)
  const [epubData, setEpubData] = useState<any | null>(editingBook ? null : initialEpubData)
  const [epubCommitted, setEpubCommitted] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null)
  const [savedBook, setSavedBook] = useState<AdminBookRecord | null>(editingBook ?? null)

  useEffect(() => {
    setStep(initialStep)
  }, [initialStep])

  // Smart prompt controls
  const [fieldOverrides, setFieldOverrides] = useState<FieldCheckOverrides>({})
  const [promptPasteOpen, setPromptPasteOpen] = useState(false)
  const [runningGeminiStep1, setRunningGeminiStep1] = useState(false)
  const [autoStartStep2Gemini, setAutoStartStep2Gemini] = useState(false)
  const [geminiTabId, setGeminiTabId] = useState<string>('')
  const geminiStep1AbortRef = useRef<AbortController | null>(null)
  const [promptJsonInput, setPromptJsonInput] = useState('')
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [copiedFactCheckPrompt, setCopiedFactCheckPrompt] = useState(false)
  const [showPromptPreview, setShowPromptPreview] = useState<'smart' | 'factcheck' | null>(null)

  // Book fields
  const [title, setTitle] = useState(editingBook?.title || '')
  const [slug, setSlug] = useState(editingBook?.slug || '')
  const [level, setLevel] = useState<AdminBookRecord['level']>(editingBook?.level || 'B1')
  const [publishedYear, setPublishedYear] = useState(
    editingBook?.publishedYear ? String(editingBook.publishedYear) : '',
  )
  const initialDesc = useMemo(
    () => parseBilingualText(editingBook?.description),
    [editingBook?.description],
  )
  const [genresText, setGenresText] = useState(joinCsvList(editingBook?.genres))
  const [descriptionFa, setDescriptionFa] = useState(initialDesc.fa)
  const [descriptionEn, setDescriptionEn] = useState(initialDesc.en)
  const [descLangTab, setDescLangTab] = useState<'fa' | 'en'>(
    initialDesc.fa || !initialDesc.en ? 'fa' : 'en',
  )
  const [coverFrom, setCoverFrom] = useState(editingBook?.coverFrom || '#3b2d1f')
  const [coverTo, setCoverTo] = useState(editingBook?.coverTo || '#1a140e')
  const [coverAccent, setCoverAccent] = useState(editingBook?.coverAccent || '#d4a843')
  const [coverImageId, setCoverImageId] = useState(editingBook?.coverImageId || '')
  const [coverImageUrl, setCoverImageUrl] = useState(editingBook?.coverImageUrl || '')
  const [coverBlurhash, setCoverBlurhash] = useState('')
  const [coverDirty, setCoverDirty] = useState(false)
  const [isPublished, setIsPublished] = useState(editingBook ? editingBook.isPublished : false)
  const [isPremium, setIsPremium] = useState(Boolean(editingBook?.isPremium))
  const [allowDownload, setAllowDownload] = useState(
    editingBook ? editingBook.allowDownload : true,
  )

  // Author selection / inline bilingual author form (never auto-default to first author)
  const [authorMode, setAuthorMode] = useState<'existing' | 'new'>(
    editingBook?.authorId || authors.length > 0 ? 'existing' : 'new',
  )
  const [authorId, setAuthorId] = useState(editingBook?.authorId || '')
  const [authorTab, setAuthorTab] = useState<AuthorTab>('fa')

  const initialExistingAuthor = useMemo(
    () =>
      (editingBook?.authorId || authors.length > 0) && editingBook?.authorId
        ? authors.find((a) => a.id === editingBook.authorId) || null
        : null,
    [authors, editingBook?.authorId],
  )

  // Full editable author fields (used in BOTH 'existing' and 'new' modes)
  const [authorName, setAuthorName] = useState(initialExistingAuthor?.name || '')
  const [authorNameFa, setAuthorNameFa] = useState(initialExistingAuthor?.nameFa || '')
  const [authorSlug, setAuthorSlug] = useState(initialExistingAuthor?.slug || '')
  const [authorNationality, setAuthorNationality] = useState(initialExistingAuthor?.nationality || '')
  const [authorNationalityFa, setAuthorNationalityFa] = useState(
    initialExistingAuthor?.nationalityFa || '',
  )
  const [authorEra, setAuthorEra] = useState<AdminAuthorRecord['era']>(
    initialExistingAuthor?.era || 'Modern',
  )
  const [authorEraFa, setAuthorEraFa] = useState(initialExistingAuthor?.eraFa || '')
  const [authorBirthYear, setAuthorBirthYear] = useState(
    initialExistingAuthor?.birthYear !== null && initialExistingAuthor?.birthYear !== undefined
      ? String(initialExistingAuthor.birthYear)
      : '',
  )
  const [authorDeathYear, setAuthorDeathYear] = useState(
    initialExistingAuthor?.deathYear !== null && initialExistingAuthor?.deathYear !== undefined
      ? String(initialExistingAuthor.deathYear)
      : '',
  )
  const [authorBio, setAuthorBio] = useState(initialExistingAuthor?.bio || '')
  const [authorBioFa, setAuthorBioFa] = useState(initialExistingAuthor?.bioFa || '')
  const [authorBiography, setAuthorBiography] = useState(initialExistingAuthor?.biography || '')
  const [authorBiographyFa, setAuthorBiographyFa] = useState(
    initialExistingAuthor?.biographyFa || '',
  )
  const [authorNotableWorks, setAuthorNotableWorks] = useState(
    joinCsvList(initialExistingAuthor?.notableWorks),
  )
  const [authorTags, setAuthorTags] = useState(joinCsvList(initialExistingAuthor?.tags))
  const [authorWebsite, setAuthorWebsite] = useState(initialExistingAuthor?.website || '')
  const [authorWikipedia, setAuthorWikipedia] = useState(initialExistingAuthor?.wikipedia || '')
  const [authorPhotoId, setAuthorPhotoId] = useState(initialExistingAuthor?.photoId || '')
  const [authorPhotoUrl, setAuthorPhotoUrl] = useState(initialExistingAuthor?.photoUrl || '')
  const [authorPhotoDirty, setAuthorPhotoDirty] = useState(false)
  const [fetchingAuthorPhoto, setFetchingAuthorPhoto] = useState(false)
  const [authorFeatured, setAuthorFeatured] = useState(Boolean(initialExistingAuthor?.featured))

  const epubInputRef = useRef<HTMLInputElement | null>(null)
  const coverEpubInputRef = useRef<HTMLInputElement | null>(null)
  const [draggingCoverEpub, setDraggingCoverEpub] = useState(false)
  const lastLoadedAuthorIdRef = useRef<string | null>(initialExistingAuthor?.id ?? null)

  const selectedAuthor = useMemo(
    () => authors.find((a) => a.id === authorId) || null,
    [authors, authorId],
  )

  useEffect(() => {
    if (authorMode !== 'existing') {
      lastLoadedAuthorIdRef.current = null
      return
    }
    const targetId = selectedAuthor?.id || ''
    if (lastLoadedAuthorIdRef.current === targetId) return
    lastLoadedAuthorIdRef.current = targetId

    if (selectedAuthor) {
      setAuthorName(selectedAuthor.name || '')
      setAuthorNameFa(selectedAuthor.nameFa || '')
      setAuthorSlug(selectedAuthor.slug || '')
      setAuthorNationality(selectedAuthor.nationality || '')
      setAuthorNationalityFa(selectedAuthor.nationalityFa || '')
      setAuthorEra(selectedAuthor.era || 'Modern')
      setAuthorEraFa(selectedAuthor.eraFa || '')
      setAuthorBirthYear(
        selectedAuthor.birthYear !== null && selectedAuthor.birthYear !== undefined
          ? String(selectedAuthor.birthYear)
          : '',
      )
      setAuthorDeathYear(
        selectedAuthor.deathYear !== null && selectedAuthor.deathYear !== undefined
          ? String(selectedAuthor.deathYear)
          : '',
      )
      setAuthorBio(selectedAuthor.bio || '')
      setAuthorBioFa(selectedAuthor.bioFa || '')
      setAuthorBiography(selectedAuthor.biography || '')
      setAuthorBiographyFa(selectedAuthor.biographyFa || '')
      setAuthorNotableWorks(joinCsvList(selectedAuthor.notableWorks))
      setAuthorTags(joinCsvList(selectedAuthor.tags))
      setAuthorWebsite(selectedAuthor.website || '')
      setAuthorWikipedia(selectedAuthor.wikipedia || '')
      setAuthorPhotoId(selectedAuthor.photoId || '')
      setAuthorPhotoUrl(selectedAuthor.photoUrl || '')
      setAuthorPhotoDirty(false)
      setAuthorFeatured(Boolean(selectedAuthor.featured))
    } else {
      setAuthorName('')
      setAuthorNameFa('')
      setAuthorSlug('')
      setAuthorNationality('')
      setAuthorNationalityFa('')
      setAuthorEra('Modern')
      setAuthorEraFa('')
      setAuthorBirthYear('')
      setAuthorDeathYear('')
      setAuthorBio('')
      setAuthorBioFa('')
      setAuthorBiography('')
      setAuthorBiographyFa('')
      setAuthorNotableWorks('')
      setAuthorTags('')
      setAuthorWebsite('')
      setAuthorWikipedia('')
      setAuthorPhotoId('')
      setAuthorPhotoUrl('')
      setAuthorPhotoDirty(false)
      setAuthorFeatured(false)
    }
  }, [authorMode, selectedAuthor])

  const duplicateBook = useMemo(
    () =>
      findDuplicateBook(
        allBooks,
        title,
        slug || buildSmartSlug(title),
        savedBook?.id || editingBook?.id,
      ),
    [allBooks, editingBook?.id, savedBook?.id, slug, title],
  )

  const duplicateAuthor = useMemo(
    () =>
      authorMode === 'new'
        ? findDuplicateAuthor(authors, authorName, authorSlug || buildSmartSlug(authorName))
        : null,
    [authorMode, authorName, authorSlug, authors],
  )

  const parsedGenres = useMemo(() => splitCsvList(genresText), [genresText])

  const levelOptions = useMemo<SearchableOption[]>(
    () =>
      CEFR_LEVELS.map((l) => ({
        value: l.value,
        label: l.label,
        keywords: `${l.value} ${l.label}`,
      })),
    [],
  )

  const authorOptions = useMemo<SearchableOption[]>(
    () =>
      authors.map((a) => ({
        value: a.id,
        label: a.nameFa || a.name,
        subtitle: a.nameFa ? a.name : undefined,
        badge: a.eraFa || undefined,
        keywords: `${a.name} ${a.nameFa || ''} ${a.slug} ${a.nationalityFa || ''} ${a.nationality || ''} ${a.eraFa || ''} ${a.era || ''}`,
      })),
    [authors],
  )

  const unifiedEraOptions = useMemo(() => buildUnifiedEraOptions(authors), [authors])
  const eraCategoryOptions = useMemo<SearchableOption[]>(
    () =>
      STANDARD_ERA_OPTIONS.map((e) => ({
        value: e.value,
        label: e.labelFa,
        subtitle: e.labelEn,
        keywords: e.keywords,
      })),
    [],
  )
  const nationalityFaOptions = useMemo(
    () => buildUnifiedNationalityOptions(authors, 'fa'),
    [authors],
  )
  const nationalityEnOptions = useMemo(
    () => buildUnifiedNationalityOptions(authors, 'en'),
    [authors],
  )

  const isCustomEra = Boolean(authorEraFa.trim() && !matchStandardEra(authorEraFa))

  const setOverride = (key: string, checked: boolean) => {
    setFieldOverrides((prev) => ({ ...prev, [key]: checked }))
  }

  // Smart prompt field registry (automatically tracks filled vs empty)
  const promptFields = useMemo<SmartPromptFieldDef[]>(() => {
    const list: SmartPromptFieldDef[] = [
      {
        key: 'title',
        label: 'عنوان انگلیسی',
        value: title,
        hint: 'عنوان رسمی انگلیسی کتاب',
        example: 'Pride and Prejudice',
        group: 'book',
      },
      {
        key: 'slug',
        label: 'اسلاگ',
        value: slug,
        hint: 'شناسه انگلیسی با خط تیره (kebab-case)',
        example: 'pride-and-prejudice',
        group: 'book',
      },
      {
        key: 'level',
        label: 'سطح CEFR',
        value: editingBook ? level : epubData?.level ? level : '',
        hint: 'یکی از A1, A2, B1, B2, C1, C2 متناسب با دشواری متن',
        example: 'B2',
        group: 'book',
      },
      {
        key: 'publishedYear',
        label: 'سال انتشار',
        value: publishedYear,
        hint: 'سال انتشار میلادی (عدد صحیح)',
        example: 1813,
        group: 'book',
      },
      {
        key: 'genres',
        label: 'ژانرها',
        value: genresText,
        hint: 'آرایه‌ای از ژانرهای انگلیسی (۲ تا ۴ مورد)',
        example: ['Classic', 'Drama'],
        group: 'book',
      },
      {
        key: 'descriptionFa',
        label: 'خلاصه فارسی',
        value: descriptionFa,
        hint: 'معرفی کوتاه، جذاب و دقیق فارسی کتاب در ۲ تا ۴ جمله',
        example: 'معرفی فارسی کتاب...',
        group: 'book',
      },
      {
        key: 'descriptionEn',
        label: 'خلاصه انگلیسی',
        value: descriptionEn,
        hint: 'Concise 2-4 sentence English book summary',
        example: 'A classic novel about...',
        group: 'book',
      },
    ]

    if (authorMode === 'new' || (authorMode === 'existing' && Boolean(selectedAuthor))) {
      list.push(
        {
          key: 'name',
          label: 'نام انگلیسی نویسنده',
          value: authorName,
          hint: 'نام کامل نویسنده به انگلیسی',
          example: 'Jane Austen',
          group: 'author',
        },
        {
          key: 'nameFa',
          label: 'نام فارسی نویسنده',
          value: authorNameFa,
          hint: 'نام رایج فارسی نویسنده',
          example: 'جین آستین',
          group: 'author',
        },
        {
          key: 'slug',
          label: 'اسلاگ نویسنده',
          value: authorSlug,
          hint: 'شناسه انگلیسی نویسنده (kebab-case)',
          example: 'jane-austen',
          group: 'author',
        },
        {
          key: 'nationalityFa',
          label: 'ملیت فارسی',
          value: authorNationalityFa,
          hint: 'ملیت نویسنده به فارسی',
          example: 'بریتانیایی',
          group: 'author',
        },
        {
          key: 'nationality',
          label: 'ملیت انگلیسی',
          value: authorNationality,
          hint: 'ملیت نویسنده به انگلیسی',
          example: 'British',
          group: 'author',
        },
        {
          key: 'birthYear',
          label: 'سال تولد',
          value: authorBirthYear,
          hint: 'سال تولد میلادی (عدد)',
          example: 1775,
          group: 'author',
        },
        {
          key: 'deathYear',
          label: 'سال وفات',
          value: authorDeathYear,
          hint: 'سال وفات میلادی (عدد یا null اگر در قید حیات است)',
          example: 1817,
          group: 'author',
        },
        {
          key: 'era',
          label: 'دوره ادبی',
          value: authorEraFa ? authorEra : '',
          hint: 'یکی از Augustan, Romantic, Victorian, Edwardian, Modern, Postmodern — یا اگر مناسب نبود، دوره تاریخی دقیق به انگلیسی (مثل Elizabethan یا Renaissance)',
          example: 'Romantic',
          group: 'author',
        },
        {
          key: 'eraFa',
          label: 'نام فارسی دوره',
          value: authorEraFa,
          hint: 'معادل فارسی دوره ادبی',
          example: 'دوران رمانتیک',
          group: 'author',
        },
        {
          key: 'bioFa',
          label: 'بیوگرافی کوتاه فارسی',
          value: authorBioFa,
          hint: 'معرفی ۱ تا ۲ جمله‌ای فارسی',
          example: 'رمان‌نویس برجسته انگلیسی...',
          group: 'author',
        },
        {
          key: 'biographyFa',
          label: 'زندگی‌نامه کامل فارسی',
          value: authorBiographyFa,
          hint: 'متن کامل زندگی‌نامه فارسی (Markdown مجاز است)',
          example: 'متن زندگی‌نامه...',
          group: 'author',
        },
        {
          key: 'bio',
          label: 'بیوگرافی کوتاه انگلیسی',
          value: authorBio,
          hint: '1-2 sentence English bio',
          example: 'English novelist known for...',
          group: 'author',
        },
        {
          key: 'biography',
          label: 'زندگی‌نامه کامل انگلیسی',
          value: authorBiography,
          hint: 'Full English biography',
          example: 'Detailed biography...',
          group: 'author',
        },
        {
          key: 'notableWorks',
          label: 'آثار برجسته',
          value: authorNotableWorks,
          hint: 'آرایه ۳ تا ۵ اثر مهم انگلیسی',
          example: ['Pride and Prejudice', 'Emma'],
          group: 'author',
        },
        {
          key: 'tags',
          label: 'برچسب‌های نویسنده',
          value: authorTags,
          hint: 'آرایه کوتاه برچسب‌های فارسی سبک/موضوع',
          example: ['رمان کلاسیک', 'ادبیات انگلیسی'],
          group: 'author',
        },
        {
          key: 'website',
          label: 'وب‌سایت',
          value: authorWebsite,
          hint: 'URL رسمی یا رشته خالی',
          example: '',
          group: 'author',
        },
        {
          key: 'wikipedia',
          label: 'ویکی‌پدیا',
          value: authorWikipedia,
          hint: 'لینک صفحه ویکی‌پدیا انگلیسی',
          example: 'https://en.wikipedia.org/wiki/...',
          group: 'author',
        },
      )
    } else {
      // Even when no existing author is manually picked yet, always ask AI for author
      // identity so applySmartJson can auto-select an existing match or switch to 'new'.
      list.push(
        {
          key: 'name',
          label: 'نام انگلیسی نویسنده',
          value: authorName,
          hint: 'نام کامل نویسنده کتاب به انگلیسی',
          example: 'James Clear',
          group: 'author',
        },
        {
          key: 'nameFa',
          label: 'نام فارسی نویسنده',
          value: authorNameFa,
          hint: 'نام رایج فارسی نویسنده کتاب',
          example: 'جیمز کلیر',
          group: 'author',
        },
        {
          key: 'slug',
          label: 'اسلاگ نویسنده',
          value: authorSlug,
          hint: 'شناسه انگلیسی نویسنده (kebab-case)',
          example: 'james-clear',
          group: 'author',
        },
      )
    }

    return list
  }, [
    authorBio,
    authorBioFa,
    authorBiography,
    authorBiographyFa,
    authorBirthYear,
    authorDeathYear,
    authorEra,
    authorEraFa,
    authorMode,
    selectedAuthor,
    authorName,
    authorNameFa,
    authorNationality,
    authorNationalityFa,
    authorNotableWorks,
    authorSlug,
    authorTags,
    authorWebsite,
    authorWikipedia,
    descriptionEn,
    descriptionFa,
    editingBook,
    epubData?.level,
    genresText,
    level,
    publishedYear,
    slug,
    title,
  ])

  const authorKey = (k: string) => (k === 'slug' ? 'authorSlug' : k)

  // Handle unique override keys for overlapping `slug` between book and author
  const fieldOverrideFor = (group: 'book' | 'author', key: string, currentValue: string) => {
    const id = group === 'author' && key === 'slug' ? 'authorSlug' : key
    return isFieldChecked(id, currentValue, fieldOverrides)
  }

  const effectiveSmartFields = useMemo(
    () =>
      promptFields.map((f) => ({
        ...f,
        _overrideId: f.group === 'author' && f.key === 'slug' ? 'authorSlug' : f.key,
      })),
    [promptFields],
  )

  const includeAuthorInPrompt = authorMode === 'new' || (authorMode === 'existing' && Boolean(selectedAuthor))

  const promptNormalizedContext = useMemo(() => {
    const remappedOverrides: FieldCheckOverrides = {}
    for (const f of effectiveSmartFields) {
      if (Object.prototype.hasOwnProperty.call(fieldOverrides, f._overrideId)) {
        remappedOverrides[f.key === 'slug' && f.group === 'author' ? 'author.__slug__' : f.key] =
          fieldOverrides[f._overrideId]
      }
    }
    const normalizedFields = effectiveSmartFields.map((f) => ({
      ...f,
      key: f.key === 'slug' && f.group === 'author' ? 'author.__slug__' : f.key,
    }))
    const entityLabel = includeAuthorInPrompt
      ? authorMode === 'new'
        ? 'این کتاب و نویسنده جدید'
        : 'این کتاب و نویسنده انتخاب‌شده'
      : 'این کتاب'
    const extraContext = epubData
      ? `کتاب استخراج‌شده از EPUB: «${epubData.title || title}» (${epubData.chapters?.length || 0} فصل، ${epubData.totalPages || epubData.pages?.length || 0} صفحه).`
      : authorMode === 'existing' && selectedAuthor
        ? `نویسنده انتخاب‌شده: ${authorNameFa || selectedAuthor.nameFa || authorName || selectedAuthor.name} (${authorName || selectedAuthor.name})`
        : undefined
    return {
      remappedOverrides,
      normalizedFields,
      entityLabel,
      extraContext,
      nestedBookAuthor: includeAuthorInPrompt,
    }
  }, [
    authorMode,
    authorName,
    authorNameFa,
    effectiveSmartFields,
    epubData,
    fieldOverrides,
    includeAuthorInPrompt,
    selectedAuthor,
    title,
  ])

  const builtPrompt = useMemo(() => {
    const res = buildSmartFieldPrompt({
      entityLabel: promptNormalizedContext.entityLabel,
      fields: promptNormalizedContext.normalizedFields,
      overrides: promptNormalizedContext.remappedOverrides,
      nestedBookAuthor: promptNormalizedContext.nestedBookAuthor,
      extraContext: promptNormalizedContext.extraContext,
    })
    return {
      ...res,
      prompt: res.prompt
        .replaceAll('author.__slug__', 'slug')
        .replaceAll('author.author.slug', 'author.slug'),
    }
  }, [promptNormalizedContext])

  const builtFactCheckPrompt = useMemo(() => {
    const res = buildSmartFieldPrompt({
      entityLabel: promptNormalizedContext.entityLabel,
      fields: promptNormalizedContext.normalizedFields,
      overrides: promptNormalizedContext.remappedOverrides,
      nestedBookAuthor: promptNormalizedContext.nestedBookAuthor,
      extraContext: promptNormalizedContext.extraContext,
      factCheckOnly: true,
    })
    return {
      ...res,
      prompt: res.prompt
        .replaceAll('author.__slug__', 'slug')
        .replaceAll('author.author.slug', 'author.slug'),
    }
  }, [promptNormalizedContext])

  const activeFieldCount = builtPrompt.activeCount

  // Parse EPUB first and auto-fill everything it contains
  const handleEpubUpload = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.epub')) {
      setFeedback({ type: 'error', text: 'فقط فایل با فرمت .epub مجاز است.' })
      return
    }
    setParsingEpub(true)
    setFeedback(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await parseEpubFileAction(formData)
      if (!res.success || !res.data) {
        setFeedback({ type: 'error', text: res.message || 'خواندن فایل EPUB ناموفق بود.' })
        return
      }
      const d = res.data
      setEpubData(d)
      setEpubCommitted(false)
      onEpubParsed?.(d)

      const cleared: string[] = []
      if (typeof d.title === 'string' && d.title.trim()) {
        setTitle(d.title.trim())
        cleared.push('title')
      }
      if (typeof d.slug === 'string' && d.slug.trim()) {
        setSlug(d.slug.trim())
        cleared.push('slug')
      } else if (typeof d.title === 'string' && d.title.trim()) {
        setSlug(buildSmartSlug(d.title))
        cleared.push('slug')
      }
      if (typeof d.description === 'string' && d.description.trim()) {
        const parsedDesc = parseBilingualText(d.description)
        if (parsedDesc.fa) {
          setDescriptionFa(parsedDesc.fa)
          cleared.push('descriptionFa')
        }
        if (parsedDesc.en) {
          setDescriptionEn(parsedDesc.en)
          cleared.push('descriptionEn')
        }
      }
      if (typeof d.level === 'string' && CEFR_LEVELS.some((l) => l.value === d.level)) {
        setLevel(d.level as AdminBookRecord['level'])
        cleared.push('level')
      }
      if (Array.isArray(d.genres) && d.genres.length > 0) {
        setGenresText(d.genres.join(', '))
        cleared.push('genres')
      }
      if (d.publishedYear) {
        setPublishedYear(String(d.publishedYear))
        cleared.push('publishedYear')
      }
      if (d.cover?.colors) {
        if (d.cover.colors.from) setCoverFrom(d.cover.colors.from)
        if (d.cover.colors.to) setCoverTo(d.cover.colors.to)
        if (d.cover.colors.accent) setCoverAccent(d.cover.colors.accent)
      }
      // When the EPUB ships a cover, show/use it in the cover section right away
      // instead of keeping a previously selected manual cover.
      if (d.cover?.url) {
        setCoverImageUrl('')
        setCoverImageId('')
        setCoverBlurhash(typeof d.cover.blurhash === 'string' ? d.cover.blurhash : '')
        setCoverDirty(false)
      }

      const rawAuthorName =
        typeof d.author === 'string'
          ? d.author.trim()
          : typeof d.author?.name === 'string'
            ? d.author.name.trim()
            : ''
      if (rawAuthorName) {
        const match = authors.find(
          (a) =>
            a.name.toLowerCase() === rawAuthorName.toLowerCase() ||
            a.slug.toLowerCase() === buildSmartSlug(rawAuthorName).toLowerCase(),
        )
        if (match) {
          setAuthorMode('existing')
          setAuthorId(match.id)
        } else {
          setAuthorMode('new')
          setAuthorName(rawAuthorName)
          setAuthorSlug(buildSmartSlug(rawAuthorName))
          cleared.push('name', 'authorSlug')
        }
      }

      setFieldOverrides((prev) => clearOverridesForKeys(prev, cleared))
      setFeedback({
        type: 'success',
        text: `EPUB خوانده شد (${formatFaNumber(d.chapters?.length || 0)} فصل، ${formatFaNumber(d.totalPages || d.pages?.length || 0)} صفحه). فیلدهای پرشده به‌صورت خودکار از پرامپت خارج شدند.`,
      })
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'خطا در تحلیل فایل EPUB.' })
    } finally {
      setParsingEpub(false)
    }
  }

  const handleClearEpub = () => {
    setEpubData(null)
    setEpubCommitted(false)
    onEpubParsed?.(null)
  }

  const handleCopySmartPrompt = async () => {
    if (!builtPrompt.prompt) {
      setFeedback({ type: 'error', text: 'هیچ فیلدی برای ساخت پرامپت یافت نشد.' })
      return
    }
    try {
      await navigator.clipboard.writeText(builtPrompt.prompt)
      setCopiedPrompt(true)
      setTimeout(() => setCopiedPrompt(false), 1800)
    } catch {
      setFeedback({ type: 'error', text: 'دسترسی به کلیپ‌بورد مسدود است؛ از «مشاهده» کپی کنید.' })
      setShowPromptPreview('smart')
    }
  }

  const handleCopyFactCheckPrompt = async () => {
    if (!builtFactCheckPrompt.prompt) {
      setFeedback({ type: 'error', text: 'هیچ فیلد پرشده‌ای برای فکت‌چک وجود ندارد.' })
      return
    }
    try {
      await navigator.clipboard.writeText(builtFactCheckPrompt.prompt)
      setCopiedFactCheckPrompt(true)
      setTimeout(() => setCopiedFactCheckPrompt(false), 1800)
    } catch {
      setFeedback({ type: 'error', text: 'دسترسی به کلیپ‌بورد مسدود است؛ پیش‌نمایش فکت‌چک باز شد.' })
      setShowPromptPreview('factcheck')
    }
  }

  // Merge ONLY returned JSON keys into form without touching unchecked fields
  const applySmartJson = (rawText: string) => {
    let raw: any
    try {
      raw = JSON.parse(stripJsonFences(rawText))
    } catch (err: any) {
      setFeedback({ type: 'error', text: `JSON نامعتبر است: ${err?.message || 'خطای نحو'}` })
      return
    }

    const book = raw?.book && typeof raw.book === 'object' ? raw.book : raw
    const listToCsv = (val: unknown) =>
      Array.isArray(val)
        ? val.map((v) => String(v).trim()).filter(Boolean).join(', ')
        : typeof val === 'string'
          ? val
          : ''

    const updatedKeys: string[] = []
    if (typeof book?.title === 'string' && book.title.trim()) {
      setTitle(book.title.trim())
      updatedKeys.push('title')
    }
    if (typeof book?.slug === 'string' && book.slug.trim()) {
      setSlug(book.slug.trim())
      updatedKeys.push('slug')
    }
    if (CEFR_LEVELS.some((l) => l.value === book?.level)) {
      setLevel(book.level as AdminBookRecord['level'])
      updatedKeys.push('level')
    }
    if (book?.publishedYear !== undefined && book?.publishedYear !== null && String(book.publishedYear).trim()) {
      setPublishedYear(String(book.publishedYear))
      updatedKeys.push('publishedYear')
    }
    if (book?.genres !== undefined) {
      const genresCsv = listToCsv(book.genres)
      if (genresCsv) {
        setGenresText(genresCsv)
        updatedKeys.push('genres')
      }
    }
    if (typeof book?.descriptionFa === 'string' && book.descriptionFa.trim()) {
      setDescriptionFa(book.descriptionFa.trim())
      updatedKeys.push('descriptionFa')
    }
    if (typeof book?.descriptionEn === 'string' && book.descriptionEn.trim()) {
      setDescriptionEn(book.descriptionEn.trim())
      updatedKeys.push('descriptionEn')
    }
    if (typeof book?.description === 'string' && book.description.trim()) {
      const parsedDesc = parseBilingualText(book.description)
      if (parsedDesc.fa && !book.descriptionFa) {
        setDescriptionFa(parsedDesc.fa)
        updatedKeys.push('descriptionFa')
      }
      if (parsedDesc.en && !book.descriptionEn) {
        setDescriptionEn(parsedDesc.en)
        updatedKeys.push('descriptionEn')
      }
    }
    if (typeof book?.coverFrom === 'string') setCoverFrom(book.coverFrom)
    if (typeof book?.coverTo === 'string') setCoverTo(book.coverTo)
    if (typeof book?.coverAccent === 'string') setCoverAccent(book.coverAccent)

    const authorObj =
      raw?.author && typeof raw.author === 'object'
        ? raw.author
        : book?.author && typeof book.author === 'object'
          ? book.author
          : typeof raw?.author === 'string' && raw.author.trim()
            ? { name: raw.author.trim() }
            : typeof book?.author === 'string' && book.author.trim()
              ? { name: book.author.trim() }
              : null

    if (authorObj) {
      const aName = typeof authorObj.name === 'string' ? authorObj.name.trim() : ''
      const aSlug = typeof authorObj.slug === 'string' ? authorObj.slug.trim() : ''

      // Always match against existing authors when no author is explicitly selected yet
      // (or when in 'new' mode matching an already-saved author). If found, select it;
      // otherwise switch to 'new' mode so the JSON creates the new author.
      if (!selectedAuthor || (authorMode === 'new' && (aSlug || aName))) {
        const matched = authors.find(
          (a) =>
            (aSlug && a.slug.toLowerCase() === aSlug.toLowerCase()) ||
            (aName && a.name.toLowerCase() === aName.toLowerCase()),
        )
        if (matched) {
          lastLoadedAuthorIdRef.current = matched.id
          setAuthorMode('existing')
          setAuthorId(matched.id)
          setAuthorName(matched.name || '')
          setAuthorNameFa(matched.nameFa || '')
          setAuthorSlug(matched.slug || '')
          setAuthorNationality(matched.nationality || '')
          setAuthorNationalityFa(matched.nationalityFa || '')
          setAuthorEra(matched.era || 'Modern')
          setAuthorEraFa(matched.eraFa || '')
          setAuthorBirthYear(
            matched.birthYear !== null && matched.birthYear !== undefined
              ? String(matched.birthYear)
              : '',
          )
          setAuthorDeathYear(
            matched.deathYear !== null && matched.deathYear !== undefined
              ? String(matched.deathYear)
              : '',
          )
          setAuthorBio(matched.bio || '')
          setAuthorBioFa(matched.bioFa || '')
          setAuthorBiography(matched.biography || '')
          setAuthorBiographyFa(matched.biographyFa || '')
          setAuthorNotableWorks(joinCsvList(matched.notableWorks))
          setAuthorTags(joinCsvList(matched.tags))
          setAuthorWebsite(matched.website || '')
          setAuthorWikipedia(matched.wikipedia || '')
          setAuthorFeatured(Boolean(matched.featured))
        } else {
          setAuthorMode('new')
        }
      }

      if (aName) {
        setAuthorName(aName)
        updatedKeys.push('name')
      }
      if (typeof authorObj.nameFa === 'string' && authorObj.nameFa.trim()) {
        setAuthorNameFa(authorObj.nameFa.trim())
        updatedKeys.push('nameFa')
      }
      if (aSlug) {
        setAuthorSlug(aSlug)
        updatedKeys.push('authorSlug')
      }
      if (typeof authorObj.nationality === 'string' && authorObj.nationality.trim()) {
        setAuthorNationality(authorObj.nationality.trim())
        updatedKeys.push('nationality')
      }
      if (typeof authorObj.nationalityFa === 'string' && authorObj.nationalityFa.trim()) {
        setAuthorNationalityFa(authorObj.nationalityFa.trim())
        updatedKeys.push('nationalityFa')
      }
      if (AUTHOR_ERAS.some((e) => e.value === authorObj.era)) {
        setAuthorEra(authorObj.era as AdminAuthorRecord['era'])
        updatedKeys.push('era')
      }
      if (typeof authorObj.eraFa === 'string' && authorObj.eraFa.trim()) {
        setAuthorEraFa(authorObj.eraFa.trim())
        updatedKeys.push('eraFa')
      }
      if (authorObj.birthYear !== undefined && authorObj.birthYear !== null) {
        setAuthorBirthYear(String(authorObj.birthYear))
        updatedKeys.push('birthYear')
      }
      if (authorObj.deathYear === null) {
        setAuthorDeathYear('')
        updatedKeys.push('deathYear')
      } else if (authorObj.deathYear !== undefined) {
        setAuthorDeathYear(String(authorObj.deathYear))
        updatedKeys.push('deathYear')
      }
      if (typeof authorObj.bio === 'string' && authorObj.bio.trim()) {
        setAuthorBio(authorObj.bio.trim())
        updatedKeys.push('bio')
      }
      if (typeof authorObj.bioFa === 'string' && authorObj.bioFa.trim()) {
        setAuthorBioFa(authorObj.bioFa.trim())
        updatedKeys.push('bioFa')
      }
      if (typeof authorObj.biography === 'string' && authorObj.biography.trim()) {
        setAuthorBiography(authorObj.biography.trim())
        updatedKeys.push('biography')
      }
      if (typeof authorObj.biographyFa === 'string' && authorObj.biographyFa.trim()) {
        setAuthorBiographyFa(authorObj.biographyFa.trim())
        updatedKeys.push('biographyFa')
      }
      const worksCsv = listToCsv(authorObj.notableWorks)
      if (worksCsv) {
        setAuthorNotableWorks(worksCsv)
        updatedKeys.push('notableWorks')
      }
      const tagsCsv = listToCsv(authorObj.tags)
      if (tagsCsv) {
        setAuthorTags(tagsCsv)
        updatedKeys.push('tags')
      }
      if (typeof authorObj.website === 'string' && authorObj.website.trim()) {
        setAuthorWebsite(authorObj.website.trim())
        updatedKeys.push('website')
      }
      if (typeof authorObj.wikipedia === 'string' && authorObj.wikipedia.trim()) {
        setAuthorWikipedia(authorObj.wikipedia.trim())
        updatedKeys.push('wikipedia')
      }
      if (typeof authorObj.featured === 'boolean') setAuthorFeatured(authorObj.featured)
    }

    setFieldOverrides((prev) => clearOverridesForKeys(prev, updatedKeys))
    setPromptJsonInput('')
    setPromptPasteOpen(false)
    setFeedback({
      type: 'success',
      text:
        updatedKeys.length > 0
          ? `${formatFaNumber(updatedKeys.length)} فیلد به‌روزرسانی شد و تیک آن‌ها به‌طور خودکار خاموش گردید.`
          : 'بررسی انجام شد: هوش مصنوعی تمام فیلدهای فعلی را تایید کرد و تغییری لازم نبود.',
    })
  }

  useEffect(() => {
    if (step !== 2 || epubData || !savedBook?.slug) return
    const knownPages = Math.max(savedBook.pagesLength || 0, savedBook.pageCount || 0)
    if (knownPages === 0) return
    if (loadedContentSlugRef.current === savedBook.slug) return

    let cancelled = false
    const bookSlug = savedBook.slug
    setLoadingExistingContent(true)

    getBookContentForEditingAction(bookSlug)
      .then((content) => {
        if (cancelled) return
        // Mark as loaded only after a successful response. In React Strict Mode
        // (dev) the first effect run is cancelled immediately; marking the ref up
        // front made the second run skip the fetch and left the spinner forever.
        loadedContentSlugRef.current = bookSlug
        if (!content || !Array.isArray(content.pages) || content.pages.length === 0) {
          return
        }
        const formatted = {
          title: content.title || savedBook.title,
          slug: content.slug || savedBook.slug,
          level: content.level || savedBook.level,
          genres: savedBook.genres || [],
          description: content.description || savedBook.description || '',
          publishedYear: savedBook.publishedYear || new Date().getFullYear(),
          totalPages: content.pages.length,
          author: {
            name: savedBook.authorName || selectedAuthor?.name || 'Author',
            nameFa: savedBook.authorNameFa || selectedAuthor?.nameFa || '',
          },
          cover: {
            url: savedBook.coverImageUrl || undefined,
            colors: {
              from: coverFrom,
              to: coverTo,
              accent: coverAccent,
            },
          },
          chapters: content.chapters || [],
          pages: content.pages.map((p: any, idx: number) => ({
            pageNumber: Number(p.pageNumber) || idx + 1,
            english: String(p.english || ''),
            farsi: String(p.farsi || ''),
            type: p.type || 'text',
            meta: parsePageMeta(p.meta) ?? (typeof p.meta === 'object' && p.meta ? p.meta : undefined),
          })),
        }
        setEpubData(formatted)
      })
      .catch((err) => {
        if (cancelled) return
        console.error('Failed to load existing book content for Step 2:', err)
        setFeedback({
          type: 'error',
          text: 'بارگذاری فصل‌ها و صفحات کتاب ناموفق بود. دوباره تلاش کنید.',
        })
      })
      .finally(() => {
        if (!cancelled) setLoadingExistingContent(false)
      })

    return () => {
      cancelled = true
    }
  }, [
    step,
    epubData,
    savedBook,
    selectedAuthor?.name,
    selectedAuthor?.nameFa,
    coverFrom,
    coverTo,
    coverAccent,
  ])

  const syncedBookMetaOverride = useMemo(() => {
    const effectiveSlugValue =
      slug.trim() || savedBook?.slug || epubData?.slug || buildSmartSlug(title)
    const parsedYearNum = Number.parseInt(publishedYear, 10)
    const resolvedAuthorName = authorName.trim() || selectedAuthor?.name || ''
    const resolvedAuthorNameFa = authorNameFa.trim() || selectedAuthor?.nameFa || ''
    const resolvedAuthorSlug =
      authorSlug.trim() || selectedAuthor?.slug || (resolvedAuthorName ? buildSmartSlug(resolvedAuthorName) : '')

    const nextAuthor = resolvedAuthorName
      ? {
          name: resolvedAuthorName,
          nameFa: resolvedAuthorNameFa || resolvedAuthorName,
          slug: resolvedAuthorSlug,
        }
      : undefined

    return {
      title: title.trim() || savedBook?.title || undefined,
      slug: effectiveSlugValue || undefined,
      level,
      genres: parsedGenres.length > 0 ? parsedGenres : undefined,
      description:
        serializeBilingualText({ fa: descriptionFa, en: descriptionEn }) ||
        savedBook?.description ||
        undefined,
      publishedYear: Number.isFinite(parsedYearNum) ? parsedYearNum : savedBook?.publishedYear,
      coverFrom,
      coverTo,
      coverAccent,
      author: nextAuthor,
    }
  }, [
    title,
    slug,
    savedBook,
    epubData?.slug,
    publishedYear,
    selectedAuthor,
    authorName,
    authorNameFa,
    authorSlug,
    level,
    parsedGenres,
    descriptionFa,
    descriptionEn,
    coverFrom,
    coverTo,
    coverAccent,
  ])

  const buildSyncedEpubDraft = (effectiveSlug: string) => {
    if (!epubData) return null
    const nextDescription = serializeBilingualText({ fa: descriptionFa, en: descriptionEn })
    const nextGenres = splitCsvList(genresText)
    const parsedYearNum = Number.parseInt(publishedYear, 10)
    const resolvedAuthorName = authorName.trim() || selectedAuthor?.name || ''
    const resolvedAuthorNameFa = authorNameFa.trim() || selectedAuthor?.nameFa || ''
    const resolvedAuthorSlug =
      authorSlug.trim() || selectedAuthor?.slug || (resolvedAuthorName ? buildSmartSlug(resolvedAuthorName) : '')

    const nextAuthor = resolvedAuthorName
      ? {
          name: resolvedAuthorName,
          nameFa: resolvedAuthorNameFa || resolvedAuthorName,
          slug: resolvedAuthorSlug,
        }
      : epubData.author

    return {
      ...epubData,
      title: title.trim() || epubData.title,
      slug: effectiveSlug || epubData.slug,
      level,
      genres: nextGenres.length > 0 ? nextGenres : epubData.genres,
      description: nextDescription || epubData.description,
      publishedYear: Number.isFinite(parsedYearNum)
        ? parsedYearNum
        : epubData.publishedYear || 1900,
      author: nextAuthor,
      cover: {
        ...(epubData.cover || {}),
        colors: {
          ...(epubData.cover?.colors || {}),
          from: coverFrom,
          to: coverTo,
          accent: coverAccent,
        },
      },
    }
  }

  const handleSaveAndContinue = async () => {
    if (!title.trim()) {
      setFeedback({ type: 'error', text: 'عنوان انگلیسی کتاب الزامی است.' })
      return
    }
    if (authorMode === 'existing' && !authorId) {
      setFeedback({ type: 'error', text: 'یک نویسنده انتخاب کنید یا گزینه نویسنده جدید را بزنید.' })
      return
    }
    if (authorMode === 'existing' && selectedAuthor && !authorName.trim()) {
      setFeedback({ type: 'error', text: 'نام انگلیسی نویسنده انتخاب‌شده نمی‌تواند خالی باشد.' })
      return
    }
    if (authorMode === 'new' && !authorName.trim()) {
      setFeedback({ type: 'error', text: 'نام انگلیسی نویسنده جدید الزامی است.' })
      return
    }

    setSaving(true)
    setFeedback(null)
    try {
      const parsedYear = Number.parseInt(publishedYear, 10)
      const birth = authorBirthYear.trim() ? Number.parseInt(authorBirthYear, 10) : null
      const death = authorDeathYear.trim() ? Number.parseInt(authorDeathYear, 10) : null
      const effectiveSlug = slug.trim() || buildSmartSlug(title)
      const syncedDraft = buildSyncedEpubDraft(effectiveSlug)
      if (syncedDraft) {
        setEpubData(syncedDraft)
        onEpubParsed?.(syncedDraft)
      }

      const resolvedAuthorName = authorName.trim() || selectedAuthor?.name || ''
      const authorEditablePayload = {
        name: resolvedAuthorName,
        nameFa: authorNameFa.trim(),
        slug: authorSlug.trim() || buildSmartSlug(resolvedAuthorName),
        nationality: authorNationality.trim(),
        nationalityFa: authorNationalityFa.trim(),
        era: authorEra,
        eraFa: authorEraFa.trim(),
        birthYear: birth !== null && Number.isFinite(birth) ? birth : null,
        deathYear: death !== null && Number.isFinite(death) ? death : null,
        bio: authorBio.trim(),
        bioFa: authorBioFa.trim(),
        biography: authorBiography.trim(),
        biographyFa: authorBiographyFa.trim(),
        notableWorks: splitCsvList(authorNotableWorks),
        tags: splitCsvList(authorTags),
        website: authorWebsite.trim(),
        wikipedia: authorWikipedia.trim(),
        ...(authorPhotoDirty ? { photoId: authorPhotoId ? authorPhotoId : null } : {}),
        featured: authorFeatured,
      }

      let updatedExistingAuthor: AdminAuthorRecord | undefined
      if (authorMode === 'existing' && selectedAuthor) {
        const authorRes = await saveAuthorAdminAction({
          id: selectedAuthor.id,
          ...authorEditablePayload,
        })
        if (!authorRes.success) {
          setFeedback({ type: 'error', text: authorRes.message || 'خطا در ذخیره ویرایش نویسنده.' })
          return
        }
        updatedExistingAuthor = authorRes.data
      }

      // If an EPUB was uploaded first and not yet committed, persist book + author + chapters + pages in one step!
      if (epubData && !epubCommitted && !savedBook?.id) {
        const serializedDescription = serializeBilingualText({
          fa: descriptionFa,
          en: descriptionEn,
        })

        const bundle = {
          book: {
            title: title.trim(),
            slug: effectiveSlug,
            description: serializedDescription,
            level,
            genres: splitCsvList(genresText),
            publishedYear: Number.isFinite(parsedYear) ? parsedYear : 1900,
            coverFrom,
            coverTo,
            coverAccent,
            coverImageUrl: coverImageUrl || epubData.cover?.url || undefined,
            coverBlurhash: coverBlurhash || epubData.cover?.blurhash || undefined,
          },
          author: {
            ...authorEditablePayload,
            birthYear: authorEditablePayload.birthYear ?? undefined,
            deathYear: authorEditablePayload.deathYear ?? undefined,
          },
          chapters: epubData.chapters || [],
          pages: epubData.pages || [],
        }

        const res = await importFullBookBundleAction(JSON.stringify(bundle))
        if (!res.success) {
          setFeedback({ type: 'error', text: res.log || 'ثبت کتاب همراه با EPUB ناموفق بود.' })
          return
        }

        const [nextBooks, nextAuthors] = await Promise.all([
          listBooksAdminAction().catch(() => []),
          listAuthorsAdminAction().catch(() => []),
        ])
        const createdBook = nextBooks.find(
          (b) => b.slug === (res.bookSlug || effectiveSlug),
        )
        const resolvedSavedAuthor =
          updatedExistingAuthor ||
          nextAuthors.find(
            (a) => a.name.toLowerCase() === authorEditablePayload.name.toLowerCase(),
          )

        if (createdBook) {
          // importFullBookBundleAction defaults isPublished=true; honor user's choice accurately.
          let finalBook = createdBook
          if (!isPublished && createdBook.isPublished) {
            const toggleRes = await toggleBookPublishAdminAction(createdBook.id, false)
            if (toggleRes.success && toggleRes.data) finalBook = toggleRes.data
          }
          // If the user explicitly uploaded a custom cover image, link its Payload media ID as well.
          if (coverDirty && coverImageId) {
            const coverRes = await saveBookWithAuthorAdminAction({
              id: finalBook.id,
              title: finalBook.title,
              slug: finalBook.slug,
              description: finalBook.description,
              level: finalBook.level,
              genres: finalBook.genres,
              publishedYear: finalBook.publishedYear,
              coverFrom,
              coverTo,
              coverAccent,
              coverImageId,
              isPublished: finalBook.isPublished,
              isPremium,
              allowDownload,
              authorMode: 'existing',
              authorId: finalBook.authorId,
            })
            if (coverRes.success && coverRes.data?.book) {
              finalBook = coverRes.data.book
            }
          }
          setSavedBook(finalBook)
          setSlug(finalBook.slug)
          setCoverDirty(false)
          setEpubCommitted(true)
          onSaved({ book: finalBook, author: resolvedSavedAuthor })
        }
        await onRefreshAfterImport?.(res.bookSlug || effectiveSlug)
        setFeedback({
          type: 'success',
          text: 'کتاب، مشخصات نویسنده و تمام فصل‌ها و صفحات EPUB با موفقیت ذخیره شدند.',
        })
        setStep(2)
        return
      }

      const result = await saveBookWithAuthorAdminAction({
        id: savedBook?.id || editingBook?.id,
        title: title.trim(),
        slug: effectiveSlug || undefined,
        description: serializeBilingualText({ fa: descriptionFa, en: descriptionEn }),
        level,
        genres: splitCsvList(genresText),
        publishedYear: Number.isFinite(parsedYear) ? parsedYear : 1900,
        coverFrom,
        coverTo,
        coverAccent,
        ...(coverDirty ? { coverImageId: coverImageId ? coverImageId : null } : {}),
        isPublished,
        isPremium,
        allowDownload,
        authorMode,
        authorId: authorMode === 'existing' ? authorId : undefined,
        newAuthor: authorMode === 'new' ? authorEditablePayload : undefined,
      })

      if (!result.success || !result.data) {
        setFeedback({ type: 'error', text: result.message })
        return
      }

      setSavedBook(result.data.book)
      setSlug(result.data.book.slug)
      setCoverImageId(result.data.book.coverImageId || '')
      setCoverImageUrl(result.data.book.coverImageUrl || '')
      setCoverDirty(false)
      setAuthorPhotoDirty(false)
      onSaved({
        book: result.data.book,
        author: result.data.author || updatedExistingAuthor,
      })
      setFeedback({ type: 'success', text: result.message })
      setStep(2)
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'خطا در ثبت کتاب.' })
    } finally {
      setSaving(false)
    }
  }

  const handleDirectImportStep2 = async (rawJson: string) => {
    const res = await importBookContentAction(rawJson)
    if (res.success) {
      await onRefreshAfterImport?.(res.bookSlug || savedBook?.slug)
      setFeedback({ type: 'success', text: 'صفحات و ترجمه‌ها ذخیره شدند.' })
    }
    return {
      success: res.success,
      message: res.success ? 'صفحات ثبت شدند.' : 'ثبت صفحات ناموفق بود.',
      details: res.log,
      bookSlug: res.bookSlug || savedBook?.slug,
    }
  }

  const handleTogglePublish = async (nextPublished: boolean) => {
    if (!savedBook) return
    setSaving(true)
    setFeedback(null)
    try {
      const res = await toggleBookPublishAdminAction(savedBook.id, nextPublished)
      if (!res.success || !res.data) {
        setFeedback({ type: 'error', text: res.message })
        return
      }
      setSavedBook(res.data)
      setIsPublished(res.data.isPublished)
      onSaved({ book: res.data })
      setFeedback({ type: 'success', text: res.message })
    } finally {
      setSaving(false)
    }
  }

  const totalKnownPages = Math.max(
    savedBook?.pagesLength || 0,
    savedBook?.pageCount || 0,
    epubData?.totalPages || epubData?.pages?.length || 0,
  )

  return (
    <div className="space-y-6">
      {/* Header + Minimal Hairline Stepper (zero redundant subtitles) */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-4">
        <div className="flex flex-wrap items-center gap-6">
          <h2 className="text-lg font-bold tracking-tight text-foreground">
            {editingBook ? editingBook.title : 'کتاب جدید'}
          </h2>

          <ol className="flex items-center gap-2 text-xs">
            {STEPS.map((s, idx) => {
              const active = step === s.id
              const done = step > s.id
              const canClick = s.id === 1 || s.id === 2 || Boolean(savedBook)
              return (
                <li key={s.id} className="flex items-center gap-2">
                  {idx > 0 && <span aria-hidden="true" className="h-px w-5 bg-border" />}
                  <button
                    type="button"
                    disabled={!canClick}
                    onClick={() => canClick && setStep(s.id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 transition-colors disabled:opacity-45',
                      active
                        ? 'font-bold text-primary'
                        : done
                          ? 'font-medium text-foreground hover:text-primary'
                          : 'text-muted-foreground',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold tabular-nums',
                        active
                          ? 'bg-primary text-primary-foreground'
                          : done
                            ? 'bg-emerald-600 text-white'
                            : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {done ? <Check className="h-3 w-3" /> : formatFaNumber(s.id)}
                    </span>
                    <span>{s.title}</span>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>

        <Button type="button" variant="ghost" size="sm" onClick={onCancel} className="h-8 rounded-lg text-xs">
          <ArrowRight className="ml-1 h-3.5 w-3.5" />
          بازگشت
        </Button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="alert"
          className={cn(
            'flex items-center justify-between gap-2.5 rounded-xl border px-4 py-2.5 text-xs font-medium',
            feedback.type === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-foreground'
              : 'border-destructive/40 bg-destructive/10 text-foreground',
          )}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            aria-label="بستن پیام"
            onClick={() => setFeedback(null)}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* STEP 1: EPUB-first + Smart Field Checkboxes + Form */}
      {step === 1 && (
        <div className="space-y-5">
          {/* Z-Library Direct Search & Import */}
          {!editingBook && (
            <>
              <ZlibSearchPanel
                onSelectFile={(file) => handleEpubUpload(file)}
                disabled={parsingEpub}
              />
              <GeminiQueuePanel />
            </>
          )}

          {/* EPUB First Dropzone (Optional) */}
          {!editingBook && (
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDraggingEpub(true)
              }}
              onDragLeave={() => setDraggingEpub(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDraggingEpub(false)
                const f = e.dataTransfer.files?.[0]
                if (f) void handleEpubUpload(f)
              }}
              className={cn(
                'flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 transition-colors',
                draggingEpub
                  ? 'border-primary bg-primary/8'
                  : epubData
                    ? 'border-emerald-500/45 bg-emerald-500/5'
                    : 'border-border/80 bg-card/60',
              )}
            >
              <input
                ref={epubInputRef}
                type="file"
                accept=".epub"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void handleEpubUpload(f)
                  e.target.value = ''
                }}
              />

              <div className="flex min-w-0 items-center gap-3">
                {parsingEpub ? (
                  <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" />
                ) : epubData ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <UploadCloud className="h-5 w-5 shrink-0 text-primary" />
                )}
                <div className="min-w-0 text-xs">
                  {parsingEpub ? (
                    <span className="font-semibold text-foreground">در حال خواندن EPUB...</span>
                  ) : epubData ? (
                    <span className="font-semibold text-foreground">
                      <span dir="ltr">{epubData.title}</span>
                      <span className="mr-2 font-normal text-muted-foreground tabular-nums">
                        {formatFaNumber(epubData.chapters?.length || 0)} فصل ·{' '}
                        {formatFaNumber(epubData.totalPages || epubData.pages?.length || 0)} صفحه
                      </span>
                    </span>
                  ) : (
                    <span className="font-medium text-foreground">
                      آپلود فایل EPUB{' '}
                      <span className="font-normal text-muted-foreground">(اختیاری)</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {epubData && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClearEpub}
                    className="h-8 rounded-lg px-2.5 text-xs text-muted-foreground"
                  >
                    حذف
                  </Button>
                )}
                <Button
                  type="button"
                  variant={epubData ? 'outline' : 'secondary'}
                  size="sm"
                  disabled={parsingEpub}
                  onClick={() => epubInputRef.current?.click()}
                  className="h-8 rounded-lg px-3 text-xs font-medium"
                >
                  <FileUp className="ml-1.5 h-3.5 w-3.5" />
                  {epubData ? 'تغییر فایل' : 'انتخاب EPUB'}
                </Button>
              </div>
            </div>
          )}

          {/* Smart Field-Aware Prompt Bar */}
          <div className="rounded-xl border border-border/70 bg-card px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                <span className="font-semibold text-foreground">پرامپت هوشمند</span>
                <span className="text-muted-foreground tabular-nums">
                  {activeFieldCount > 0
                    ? `${formatFaNumber(activeFieldCount)} فیلد انتخاب شده${builtPrompt.replaceCount > 0 ? ` (${formatFaNumber(builtPrompt.replaceCount)} بازنویسی)` : ''}${builtPrompt.factCheckCount > 0 ? ` · ${formatFaNumber(builtPrompt.factCheckCount)} فیلد بررسی صحت` : ''}`
                    : builtPrompt.factCheckCount > 0
                      ? `همه فیلدها پر و خاموش هستند · ${formatFaNumber(builtPrompt.factCheckCount)} فیلد آماده بررسی صحت`
                      : 'هیچ فیلدی پر یا انتخاب نشده است'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {Object.keys(fieldOverrides).length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setFieldOverrides({})}
                    className="h-8 gap-1 rounded-lg px-2 text-[11px] text-muted-foreground"
                  >
                    <RotateCcw className="h-3 w-3" />
                    تنظیم خودکار تیک‌ها
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!builtPrompt.prompt && !builtFactCheckPrompt.prompt}
                  onClick={() =>
                    setShowPromptPreview((prev) =>
                      prev
                        ? null
                        : builtPrompt.prompt
                          ? 'smart'
                          : 'factcheck',
                    )
                  }
                  className="h-8 rounded-lg px-2 text-[11px]"
                >
                  {showPromptPreview ? 'مخفی کردن' : 'مشاهده'}
                </Button>
                <Button
                  type="button"
                  variant={runningGeminiStep1 ? 'destructive' : 'outline'}
                  size="sm"
                  disabled={!runningGeminiStep1 && !builtPrompt.prompt}
                  onClick={async () => {
                    if (runningGeminiStep1) {
                      geminiStep1AbortRef.current?.abort()
                      geminiStep1AbortRef.current = null
                      setRunningGeminiStep1(false)
                      setFeedback({ type: 'error', text: 'اجرای Gemini Web متوقف شد.' })
                      return
                    }
                    if (!builtPrompt.prompt) return
                    const controller = new AbortController()
                    geminiStep1AbortRef.current = controller
                    setRunningGeminiStep1(true)
                    try {
                      const res = await fetch('/api/admin/gemini-automate', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        signal: controller.signal,
                        body: JSON.stringify({
                          prompt: builtPrompt.prompt,
                          model: 'Helium',
                          timeoutSec: 0,
                          tabId: geminiTabId || undefined,
                        }),
                      })
                      const data = await res.json()
                      if (!res.ok) {
                        throw new Error(data.details || data.error || 'خطا در اجرای Gemini Web')
                      }
                      if (data.tabId) {
                        setGeminiTabId(String(data.tabId))
                      }
                      if (data.raw) {
                        applySmartJson(String(data.raw))
                        const parsedAuthor = data.data?.author || data.data?.book?.author
                        const nextName =
                          (typeof parsedAuthor === 'object' ? parsedAuthor?.name : parsedAuthor) ||
                          authorName
                        const nextNameFa =
                          (typeof parsedAuthor === 'object' ? parsedAuthor?.nameFa : '') ||
                          authorNameFa
                        const nextWiki =
                          (typeof parsedAuthor === 'object' ? parsedAuthor?.wikipedia : '') ||
                          authorWikipedia
                        if (!authorPhotoUrl && (nextName || nextNameFa || nextWiki)) {
                          void fetch('/api/admin/author-photo-fetch', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              name: String(nextName || '').trim(),
                              nameFa: String(nextNameFa || '').trim(),
                              wikipedia: String(nextWiki || '').trim(),
                            }),
                          })
                            .then((r) => r.json())
                            .then((photoRes) => {
                              if (photoRes?.success && photoRes.url) {
                                setAuthorPhotoUrl(photoRes.url)
                                setAuthorPhotoDirty(true)
                              }
                            })
                            .catch(() => {})
                        }
                        // Automatically advance to Step 2 and start chapter translation loop
                        setAutoStartStep2Gemini(true)
                        setStep(2)
                      } else {
                        setFeedback({ type: 'error', text: 'پاسخ خالی از Gemini Web دریافت شد.' })
                      }
                    } catch (err: any) {
                      if (err?.name === 'AbortError') return
                      setFeedback({
                        type: 'error',
                        text: err?.message || 'خطا در ارتباط با Gemini Web.',
                      })
                    } finally {
                      if (geminiStep1AbortRef.current === controller) {
                        geminiStep1AbortRef.current = null
                      }
                      setRunningGeminiStep1(false)
                    }
                  }}
                  className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
                >
                  {runningGeminiStep1 ? (
                    <Square className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                  )}
                  {runningGeminiStep1 ? 'توقف' : 'اجرا با Gemini Web'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!builtPrompt.prompt}
                  onClick={() => void handleCopySmartPrompt()}
                  className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
                >
                  {copiedPrompt ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedPrompt ? 'کپی شد' : 'کپی پرامپت'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!builtFactCheckPrompt.prompt}
                  onClick={() => void handleCopyFactCheckPrompt()}
                  className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
                  title="ساخت پرامپت اختصاصی برای راستی‌آزمایی تمام فیلدهای پرشده"
                >
                  {copiedFactCheckPrompt ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  )}
                  {copiedFactCheckPrompt ? 'فکت‌چک کپی شد' : 'کپی پرامپت فکت‌چک'}
                </Button>
                <Button
                  type="button"
                  variant={promptPasteOpen ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => setPromptPasteOpen((prev) => !prev)}
                  className="h-8 gap-1 rounded-lg px-2.5 text-xs"
                >
                  اعمال JSON
                  {promptPasteOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </Button>
              </div>
            </div>

            {showPromptPreview && (
              <pre className="mt-3 max-h-52 overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-[11px] leading-6 text-foreground">
                {showPromptPreview === 'factcheck'
                  ? builtFactCheckPrompt.prompt
                  : builtPrompt.prompt || builtFactCheckPrompt.prompt}
              </pre>
            )}

            {promptPasteOpen && (
              <div className="mt-3 space-y-2.5 border-t border-border/60 pt-3">
                <Textarea
                  dir="ltr"
                  rows={5}
                  value={promptJsonInput}
                  onChange={(e) => setPromptJsonInput(e.target.value)}
                  placeholder='{ "descriptionFa": "...", "descriptionEn": "...", "genres": ["Classic"] }'
                  className="rounded-lg bg-background font-mono text-xs"
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setPromptJsonInput('')}
                    className="h-8 rounded-lg text-xs"
                  >
                    پاک کردن
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!promptJsonInput.trim()}
                    onClick={() => applySmartJson(promptJsonInput)}
                    className="h-8 rounded-lg px-4 text-xs font-semibold"
                  >
                    اعمال روی فرم
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Main Book Fields + Cover */}
          <div className="grid gap-5 lg:grid-cols-3">
            <div className="space-y-4 rounded-xl border border-border/70 bg-card p-5 lg:col-span-2">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="bz-book-title"
                      className="inline-flex items-center gap-2 text-xs font-medium text-foreground"
                    >
                      <FieldPromptCheck
                        label="عنوان کتاب"
                        filled={isFieldFilled(title)}
                        checked={fieldOverrideFor('book', 'title', title)}
                        onChange={(c) => setOverride('title', c)}
                      />
                      عنوان انگلیسی *
                    </label>
                  </div>
                  <Input
                    id="bz-book-title"
                    dir="ltr"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Pride and Prejudice"
                    className="rounded-lg text-left"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="bz-book-slug"
                      className="inline-flex items-center gap-2 text-xs font-medium text-foreground"
                    >
                      <FieldPromptCheck
                        label="اسلاگ"
                        filled={isFieldFilled(slug)}
                        checked={fieldOverrideFor('book', 'slug', slug)}
                        onChange={(c) => setOverride('slug', c)}
                      />
                      اسلاگ
                    </label>
                    <button
                      type="button"
                      onClick={() => setSlug(buildSmartSlug(title))}
                      disabled={!title.trim()}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline disabled:opacity-40"
                    >
                      <Wand2 className="h-3 w-3" />
                      خودکار
                    </button>
                  </div>
                  <Input
                    id="bz-book-slug"
                    dir="ltr"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="pride-and-prejudice"
                    className="rounded-lg text-left"
                  />
                </div>
              </div>

              {duplicateBook && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-foreground"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    کتاب مشابهی وجود دارد: <strong dir="ltr">{duplicateBook.title}</strong>
                  </span>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
                    <FieldPromptCheck
                      label="سطح زبان"
                      filled={Boolean(editingBook || epubData?.level)}
                      checked={fieldOverrideFor('book', 'level', editingBook || epubData?.level ? level : '')}
                      onChange={(c) => setOverride('level', c)}
                    />
                    سطح (CEFR)
                  </label>
                  <SearchableSelect
                    value={level}
                    onValueChange={(v) => setLevel(v as AdminBookRecord['level'])}
                    options={levelOptions}
                    placeholder="انتخاب سطح..."
                    searchPlaceholder="جستجوی سطح (A1–C2)..."
                    ariaLabel="سطح زبان کتاب"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="bz-book-year"
                    className="inline-flex items-center gap-2 text-xs font-medium text-foreground"
                  >
                    <FieldPromptCheck
                      label="سال انتشار"
                      filled={isFieldFilled(publishedYear)}
                      checked={fieldOverrideFor('book', 'publishedYear', publishedYear)}
                      onChange={(c) => setOverride('publishedYear', c)}
                    />
                    سال انتشار
                  </label>
                  <Input
                    id="bz-book-year"
                    type="number"
                    dir="ltr"
                    value={publishedYear}
                    onChange={(e) => setPublishedYear(e.target.value)}
                    placeholder="1900"
                    className="rounded-lg text-left tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
                  <FieldPromptCheck
                    label="ژانرها"
                    filled={parsedGenres.length > 0}
                    checked={fieldOverrideFor('book', 'genres', genresText)}
                    onChange={(c) => setOverride('genres', c)}
                  />
                  ژانرها (انتخاب از لیست دوزبانه یا افزودن ژانر جدید)
                </label>
                <GenreSelector
                  value={parsedGenres}
                  onChange={(next) => setGenresText(next.join(', '))}
                  books={allBooks}
                />
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
                    <FieldPromptCheck
                      label={descLangTab === 'fa' ? 'خلاصه فارسی' : 'خلاصه انگلیسی'}
                      filled={isFieldFilled(descLangTab === 'fa' ? descriptionFa : descriptionEn)}
                      checked={fieldOverrideFor(
                        'book',
                        descLangTab === 'fa' ? 'descriptionFa' : 'descriptionEn',
                        descLangTab === 'fa' ? descriptionFa : descriptionEn,
                      )}
                      onChange={(c) =>
                        setOverride(descLangTab === 'fa' ? 'descriptionFa' : 'descriptionEn', c)
                      }
                    />
                    <span>خلاصه کتاب</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setDescLangTab('fa')}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 font-medium transition-colors',
                          descLangTab === 'fa'
                            ? 'bg-card font-semibold text-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        فارسی
                        {descriptionFa.trim() && (
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDescLangTab('en')}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 font-medium transition-colors',
                          descLangTab === 'en'
                            ? 'bg-card font-semibold text-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        English
                        {descriptionEn.trim() && (
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        )}
                      </button>
                    </div>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {formatFaNumber(
                        (descLangTab === 'fa' ? descriptionFa : descriptionEn).trim().length,
                      )}{' '}
                      کاراکتر
                    </span>
                  </div>
                </div>
                {descLangTab === 'fa' ? (
                  <Textarea
                    id="bz-book-desc"
                    rows={4}
                    value={descriptionFa}
                    onChange={(e) => setDescriptionFa(e.target.value)}
                    placeholder="معرفی کوتاه کتاب به فارسی..."
                    className="rounded-lg"
                  />
                ) : (
                  <Textarea
                    id="bz-book-desc-en"
                    dir="ltr"
                    rows={4}
                    value={descriptionEn}
                    onChange={(e) => setDescriptionEn(e.target.value)}
                    placeholder="Short book summary in English..."
                    className="rounded-lg text-left"
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-6 border-t border-border/50 pt-3 text-xs">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                    className="h-4 w-4 rounded accent-primary"
                  />
                  <span>انتشار فوری</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isPremium}
                    onChange={(e) => setIsPremium(e.target.checked)}
                    className="h-4 w-4 rounded accent-primary"
                  />
                  <span>ویژه اعضا</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={allowDownload}
                    onChange={(e) => setAllowDownload(e.target.checked)}
                    className="h-4 w-4 rounded accent-primary"
                  />
                  <span>دانلود مجاز</span>
                </label>
              </div>
            </div>

            {/* Cover preview */}
            <div className="space-y-3 rounded-xl border border-border/70 bg-card p-5">
              <div
                className="relative flex aspect-[2/3] max-h-56 w-full flex-col justify-between overflow-hidden rounded-xl p-4 text-white"
                style={{
                  background: `linear-gradient(150deg, ${coverFrom} 0%, ${coverTo} 100%)`,
                }}
              >
                {(coverImageUrl || (!coverDirty && epubData?.cover?.url)) && (
                  <img
                    src={coverImageUrl || epubData?.cover?.url}
                    alt={title || 'جلد'}
                    referrerPolicy="no-referrer"
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                  />
                )}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-black/15 to-black/25"
                />
                <span
                  className="relative z-10 text-[11px] font-semibold"
                  style={{ color: coverAccent }}
                >
                  {level}
                </span>
                <div className="relative z-10">
                  <p className="line-clamp-2 text-base font-extrabold leading-snug">
                    {title.trim() || 'Book Title'}
                  </p>
                  <p className="mt-1 text-xs opacity-90">
                    {authorName.trim() || selectedAuthor?.name || 'Author'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1 text-[11px] text-muted-foreground">
                  <span>شروع</span>
                  <input
                    type="color"
                    value={coverFrom}
                    onChange={(e) => setCoverFrom(e.target.value)}
                    className="h-8 w-full cursor-pointer rounded-md border border-border bg-background p-0.5"
                  />
                </label>
                <label className="space-y-1 text-[11px] text-muted-foreground">
                  <span>پایان</span>
                  <input
                    type="color"
                    value={coverTo}
                    onChange={(e) => setCoverTo(e.target.value)}
                    className="h-8 w-full cursor-pointer rounded-md border border-border bg-background p-0.5"
                  />
                </label>
                <label className="space-y-1 text-[11px] text-muted-foreground">
                  <span>تاکید</span>
                  <input
                    type="color"
                    value={coverAccent}
                    onChange={(e) => setCoverAccent(e.target.value)}
                    className="h-8 w-full cursor-pointer rounded-md border border-border bg-background p-0.5"
                  />
                </label>
              </div>

              <AdminImageUploader
                variant="compact"
                label="آپلود تصویر جلد"
                hint="در حالت افزودن و ویرایش کتاب می‌توانید تصویر جلد را اضافه یا تعویض کنید."
                imageUrl={coverImageUrl || (!coverDirty ? epubData?.cover?.url : '')}
                alt={title || 'تصویر جلد کتاب'}
                onUploaded={({ id, url, blurhash }) => {
                  setCoverImageId(id)
                  setCoverImageUrl(url)
                  setCoverBlurhash(blurhash || '')
                  setCoverDirty(true)
                }}
                onRemove={() => {
                  setCoverImageId('')
                  setCoverImageUrl('')
                  setCoverBlurhash('')
                  setCoverDirty(true)
                }}
              />

              {/* EPUB drop/upload directly in the cover section: extracts artwork + metadata */}
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDraggingCoverEpub(true)
                }}
                onDragLeave={() => setDraggingCoverEpub(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDraggingCoverEpub(false)
                  const f = e.dataTransfer.files?.[0]
                  if (f) void handleEpubUpload(f)
                }}
                className={cn(
                  'flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2.5 transition-colors',
                  draggingCoverEpub
                    ? 'border-primary bg-primary/8'
                    : 'border-border/70 bg-muted/20',
                )}
              >
                <input
                  ref={coverEpubInputRef}
                  type="file"
                  accept=".epub"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void handleEpubUpload(f)
                    e.target.value = ''
                  }}
                />
                <span className="text-[11px] text-muted-foreground">
                  یا فایل EPUB را اینجا رها کنید تا جلد و مشخصات کتاب از آن پر شود.
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={parsingEpub}
                  onClick={() => coverEpubInputRef.current?.click()}
                  className="h-8 shrink-0 gap-1.5 rounded-lg px-3 text-[11px] font-medium"
                >
                  {parsingEpub ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileUp className="h-3.5 w-3.5" />
                  )}
                  <span>{epubData ? 'تغییر EPUB' : 'آپلود EPUB'}</span>
                </Button>
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {BOOK_COVER_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    title={preset.label}
                    onClick={() => {
                      setCoverFrom(preset.from)
                      setCoverTo(preset.to)
                      setCoverAccent(preset.accent)
                    }}
                    className="h-7 rounded-md border border-border/60 transition-transform hover:scale-[1.03]"
                    style={{
                      background: `linear-gradient(135deg, ${preset.from}, ${preset.to})`,
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Author Section */}
          <div className="space-y-4 rounded-xl border border-border/70 bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-foreground">نویسنده</h3>
              <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
                <button
                  type="button"
                  onClick={() => setAuthorMode('existing')}
                  className={cn(
                    'rounded-md px-3 py-1 text-xs font-medium transition-colors',
                    authorMode === 'existing'
                      ? 'bg-card font-semibold text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  موجود
                </button>
                <button
                  type="button"
                  onClick={() => setAuthorMode('new')}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium transition-colors',
                    authorMode === 'new'
                      ? 'bg-card font-semibold text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  نویسنده جدید
                </button>
              </div>
            </div>

            {authorMode === 'existing' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <SearchableSelect
                  value={authorId}
                  onValueChange={(nextId) => setAuthorId(nextId)}
                  options={authorOptions}
                  clearable
                  placeholder="انتخاب یا جستجوی نویسنده..."
                  searchPlaceholder="نام فارسی، انگلیسی یا دوره ادبی..."
                  emptyText="نویسنده‌ای با این عبارت پیدا نشد."
                  ariaLabel="انتخاب نویسنده"
                />
                {selectedAuthor && (
                  <div className="flex items-center text-xs text-muted-foreground">
                    {[
                      authorNationalityFa || selectedAuthor.nationalityFa || authorNationality || selectedAuthor.nationality,
                      authorEraFa || selectedAuthor.eraFa || authorEra || selectedAuthor.era,
                    ]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </div>
                )}
              </div>
            )}

            {(authorMode === 'new' || (authorMode === 'existing' && Boolean(selectedAuthor))) && (
              <div className="space-y-4 border-t border-border/50 pt-4">
                {authorMode === 'new' && duplicateAuthor && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-foreground"
                  >
                    <span className="flex items-center gap-2">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                      نویسنده مشابه ثبت شده است: {duplicateAuthor.nameFa || duplicateAuthor.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthorMode('existing')
                        setAuthorId(duplicateAuthor.id)
                      }}
                      className="font-semibold text-primary hover:underline"
                    >
                      انتخاب
                    </button>
                  </div>
                )}

                <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setAuthorTab('fa')}
                    className={cn(
                      'rounded-md px-3 py-1 font-medium transition-colors',
                      authorTab === 'fa' ? 'bg-card font-semibold text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    اطلاعات فارسی و اصلی
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthorTab('en')}
                    className={cn(
                      'rounded-md px-3 py-1 font-medium transition-colors',
                      authorTab === 'en' ? 'bg-card font-semibold text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    انگلیسی و لینک‌ها
                  </button>
                </div>

                {authorTab === 'fa' ? (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <AdminImageUploader
                        variant="avatar"
                        label="تصویر پرتره نویسنده"
                        hint="تصویر نویسنده در صفحه نویسندگان، جزئیات کتاب و بخش کتاب روز نمایش داده می‌شود."
                        imageUrl={authorPhotoUrl}
                        alt={authorNameFa || authorName || 'تصویر نویسنده'}
                        fallbackInitial={authorNameFa || authorName || '؟'}
                        onUploaded={({ id, url }) => {
                          setAuthorPhotoId(id)
                          setAuthorPhotoUrl(url)
                          setAuthorPhotoDirty(true)
                        }}
                        onRemove={() => {
                          setAuthorPhotoId('')
                          setAuthorPhotoUrl('')
                          setAuthorPhotoDirty(true)
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={fetchingAuthorPhoto || (!authorName.trim() && !authorNameFa.trim() && !authorWikipedia.trim())}
                        onClick={async () => {
                          if (fetchingAuthorPhoto) return
                          setFetchingAuthorPhoto(true)
                          try {
                            const res = await fetch('/api/admin/author-photo-fetch', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                name: authorName,
                                nameFa: authorNameFa,
                                wikipedia: authorWikipedia,
                              }),
                            })
                            const data = await res.json()
                            if (!res.ok || !data.url) {
                              throw new Error(data.error || 'تصویر پیدا نشد.')
                            }
                            setAuthorPhotoUrl(data.url)
                            setAuthorPhotoDirty(true)
                            setFeedback({
                              type: 'success',
                              text: `پرتره نویسنده از ویکی‌پدیا (${data.title}) دریافت و ثبت شد.`,
                            })
                          } catch (err: any) {
                            setFeedback({
                              type: 'error',
                              text: err?.message || 'خطا در دریافت عکس نویسنده.',
                            })
                          } finally {
                            setFetchingAuthorPhoto(false)
                          }
                        }}
                        className="h-7 gap-1.5 rounded-lg px-2.5 text-[11px] font-medium"
                      >
                        {fetchingAuthorPhoto ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3 text-primary" />
                        )}
                        {fetchingAuthorPhoto ? 'در حال دریافت از ویکی‌پدیا...' : 'دریافت خودکار عکس از ویکی‌پدیا'}
                      </Button>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <label htmlFor="bz-na-name" className="inline-flex items-center gap-2 text-xs font-medium">
                          <FieldPromptCheck
                            label="نام انگلیسی نویسنده"
                            filled={isFieldFilled(authorName)}
                            checked={fieldOverrideFor('author', 'name', authorName)}
                            onChange={(c) => setOverride('name', c)}
                          />
                          نام انگلیسی *
                        </label>
                        <Input id="bz-na-name" dir="ltr" value={authorName} onChange={(e) => setAuthorName(e.target.value)} className="rounded-lg text-left" />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="bz-na-namefa" className="inline-flex items-center gap-2 text-xs font-medium">
                          <FieldPromptCheck
                            label="نام فارسی نویسنده"
                            filled={isFieldFilled(authorNameFa)}
                            checked={fieldOverrideFor('author', 'nameFa', authorNameFa)}
                            onChange={(c) => setOverride('nameFa', c)}
                          />
                          نام فارسی
                        </label>
                        <Input id="bz-na-namefa" value={authorNameFa} onChange={(e) => setAuthorNameFa(e.target.value)} className="rounded-lg" />
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor="bz-na-slug" className="inline-flex items-center gap-2 text-xs font-medium">
                            <FieldPromptCheck
                              label="اسلاگ نویسنده"
                              filled={isFieldFilled(authorSlug)}
                              checked={fieldOverrideFor('author', 'slug', authorSlug)}
                              onChange={(c) => setOverride(authorKey('slug'), c)}
                            />
                            اسلاگ
                          </label>
                          <button
                            type="button"
                            onClick={() => setAuthorSlug(buildSmartSlug(authorName))}
                            disabled={!authorName.trim()}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline disabled:opacity-40"
                          >
                            <Wand2 className="h-3 w-3" />
                            خودکار
                          </button>
                        </div>
                        <Input id="bz-na-slug" dir="ltr" value={authorSlug} onChange={(e) => setAuthorSlug(e.target.value)} className="rounded-lg text-left" />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-4">
                      <div className="space-y-1.5">
                        <label className="inline-flex items-center gap-2 text-xs font-medium">
                          <FieldPromptCheck label="ملیت فارسی" filled={isFieldFilled(authorNationalityFa)} checked={fieldOverrideFor('author', 'nationalityFa', authorNationalityFa)} onChange={(c) => setOverride('nationalityFa', c)} />
                          ملیت فارسی
                        </label>
                        <SearchableSelect
                          value={authorNationalityFa}
                          onValueChange={(val) => setAuthorNationalityFa(val)}
                          onSelectOption={(opt) => {
                            if (opt?.meta && !authorNationality.trim()) {
                              setAuthorNationality(opt.meta)
                            }
                          }}
                          options={nationalityFaOptions}
                          allowCustom
                          placeholder="انتخاب یا نوشتن..."
                          searchPlaceholder="جستجو یا ملیت دلخواه..."
                          ariaLabel="ملیت فارسی نویسنده"
                        />
                      </div>
                      <div className="space-y-1.5 sm:col-span-2">
                        <label className="inline-flex items-center gap-2 text-xs font-medium">
                          <FieldPromptCheck label="دوره ادبی" filled={isFieldFilled(authorEraFa)} checked={fieldOverrideFor('author', 'eraFa', authorEraFa)} onChange={(c) => { setOverride('eraFa', c); setOverride('era', c) }} />
                          دوره ادبی
                        </label>
                        <SearchableSelect
                          value={authorEraFa}
                          onValueChange={(val) => {
                            const resolved = resolveEraSelection(val, authorEra, authors)
                            setAuthorEraFa(resolved.eraFa)
                            setAuthorEra(resolved.era)
                          }}
                          options={unifiedEraOptions}
                          allowCustom
                          clearable
                          placeholder="انتخاب یا نوشتن دوره ادبی..."
                          searchPlaceholder="جستجو یا نام دوره جدید..."
                          ariaLabel="دوره ادبی نویسنده"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="bz-na-birth" className="inline-flex items-center gap-2 text-xs font-medium">
                          <FieldPromptCheck label="سال تولد" filled={isFieldFilled(authorBirthYear)} checked={fieldOverrideFor('author', 'birthYear', authorBirthYear)} onChange={(c) => setOverride('birthYear', c)} />
                          تولد
                        </label>
                        <Input id="bz-na-birth" type="number" dir="ltr" value={authorBirthYear} onChange={(e) => setAuthorBirthYear(e.target.value)} className="rounded-lg text-left tabular-nums" />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <label htmlFor="bz-na-death" className="inline-flex items-center gap-2 text-xs font-medium">
                          <FieldPromptCheck label="سال وفات" filled={isFieldFilled(authorDeathYear)} checked={fieldOverrideFor('author', 'deathYear', authorDeathYear)} onChange={(c) => setOverride('deathYear', c)} />
                          وفات
                        </label>
                        <Input id="bz-na-death" type="number" dir="ltr" value={authorDeathYear} onChange={(e) => setAuthorDeathYear(e.target.value)} className="rounded-lg text-left tabular-nums" />
                      </div>
                      <div className="flex items-end pb-2">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs">
                          <input type="checkbox" checked={authorFeatured} onChange={(e) => setAuthorFeatured(e.target.checked)} className="h-4 w-4 rounded accent-primary" />
                          <span>نویسنده برگزیده</span>
                        </label>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="bz-na-biofa" className="inline-flex items-center gap-2 text-xs font-medium">
                        <FieldPromptCheck label="بیوگرافی کوتاه فارسی" filled={isFieldFilled(authorBioFa)} checked={fieldOverrideFor('author', 'bioFa', authorBioFa)} onChange={(c) => setOverride('bioFa', c)} />
                        بیوگرافی کوتاه فارسی
                      </label>
                      <Textarea id="bz-na-biofa" rows={2} value={authorBioFa} onChange={(e) => setAuthorBioFa(e.target.value)} className="rounded-lg" />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="bz-na-fullfa" className="inline-flex items-center gap-2 text-xs font-medium">
                        <FieldPromptCheck label="زندگی‌نامه کامل فارسی" filled={isFieldFilled(authorBiographyFa)} checked={fieldOverrideFor('author', 'biographyFa', authorBiographyFa)} onChange={(c) => setOverride('biographyFa', c)} />
                        زندگی‌نامه کامل فارسی
                      </label>
                      <Textarea id="bz-na-fullfa" rows={4} value={authorBiographyFa} onChange={(e) => setAuthorBiographyFa(e.target.value)} className="rounded-lg" />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label className="inline-flex items-center gap-2 text-xs font-medium">
                          <FieldPromptCheck label="ملیت انگلیسی" filled={isFieldFilled(authorNationality)} checked={fieldOverrideFor('author', 'nationality', authorNationality)} onChange={(c) => setOverride('nationality', c)} />
                          ملیت انگلیسی
                        </label>
                        <SearchableSelect
                          value={authorNationality}
                          onValueChange={(val) => setAuthorNationality(val)}
                          onSelectOption={(opt) => {
                            if (opt?.meta && !authorNationalityFa.trim()) {
                              setAuthorNationalityFa(opt.meta)
                            }
                          }}
                          options={nationalityEnOptions}
                          allowCustom
                          dir="ltr"
                          placeholder="Select or type..."
                          searchPlaceholder="Search nationality..."
                          ariaLabel="ملیت انگلیسی نویسنده"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="bz-na-works" className="inline-flex items-center gap-2 text-xs font-medium">
                          <FieldPromptCheck label="آثار برجسته" filled={isFieldFilled(authorNotableWorks)} checked={fieldOverrideFor('author', 'notableWorks', authorNotableWorks)} onChange={(c) => setOverride('notableWorks', c)} />
                          آثار برجسته
                        </label>
                        <Input id="bz-na-works" dir="ltr" value={authorNotableWorks} onChange={(e) => setAuthorNotableWorks(e.target.value)} className="rounded-lg text-left" />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="bz-na-bio" className="inline-flex items-center gap-2 text-xs font-medium">
                        <FieldPromptCheck label="بیوگرافی کوتاه انگلیسی" filled={isFieldFilled(authorBio)} checked={fieldOverrideFor('author', 'bio', authorBio)} onChange={(c) => setOverride('bio', c)} />
                        Short Bio (EN)
                      </label>
                      <Textarea id="bz-na-bio" dir="ltr" rows={2} value={authorBio} onChange={(e) => setAuthorBio(e.target.value)} className="rounded-lg text-left" />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="bz-na-full" className="inline-flex items-center gap-2 text-xs font-medium">
                        <FieldPromptCheck label="زندگی‌نامه کامل انگلیسی" filled={isFieldFilled(authorBiography)} checked={fieldOverrideFor('author', 'biography', authorBiography)} onChange={(c) => setOverride('biography', c)} />
                        Full Biography (EN)
                      </label>
                      <Textarea id="bz-na-full" dir="ltr" rows={4} value={authorBiography} onChange={(e) => setAuthorBiography(e.target.value)} className="rounded-lg text-left" />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <label htmlFor="bz-na-tags" className="inline-flex items-center gap-2 text-xs font-medium">
                          <FieldPromptCheck label="برچسب‌ها" filled={isFieldFilled(authorTags)} checked={fieldOverrideFor('author', 'tags', authorTags)} onChange={(c) => setOverride('tags', c)} />
                          برچسب‌ها
                        </label>
                        <Input id="bz-na-tags" value={authorTags} onChange={(e) => setAuthorTags(e.target.value)} className="rounded-lg" />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="bz-na-web" className="inline-flex items-center gap-2 text-xs font-medium">
                          <FieldPromptCheck label="وب‌سایت" filled={isFieldFilled(authorWebsite)} checked={fieldOverrideFor('author', 'website', authorWebsite)} onChange={(c) => setOverride('website', c)} />
                          وب‌سایت
                        </label>
                        <Input id="bz-na-web" dir="ltr" value={authorWebsite} onChange={(e) => setAuthorWebsite(e.target.value)} className="rounded-lg text-left" />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="bz-na-wiki" className="inline-flex items-center gap-2 text-xs font-medium">
                          <FieldPromptCheck label="ویکی‌پدیا" filled={isFieldFilled(authorWikipedia)} checked={fieldOverrideFor('author', 'wikipedia', authorWikipedia)} onChange={(c) => setOverride('wikipedia', c)} />
                          ویکی‌پدیا
                        </label>
                        <Input id="bz-na-wiki" dir="ltr" value={authorWikipedia} onChange={(e) => setAuthorWikipedia(e.target.value)} className="rounded-lg text-left" />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveAndContinue()}
              className="rounded-lg px-5"
            >
              {saving && <Loader2 className="ml-1.5 h-4 w-4 animate-spin" />}
              {epubData && !epubCommitted && !savedBook?.id
                ? 'ثبت کتاب و محتوای EPUB'
                : 'ذخیره و ادامه'}
              <ArrowLeft className="mr-1.5 h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* STEP 2: Unified EPUB Batch Studio & Direct JSON Content Import */}
      {step === 2 && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
            <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => setStep2Mode('epub')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  step2Mode === 'epub'
                    ? 'bg-card font-semibold text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <FileUp className="h-3.5 w-3.5" />
                EPUB و ترجمه دسته‌ای
              </button>
              <button
                type="button"
                onClick={() => setStep2Mode('json')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  step2Mode === 'json'
                    ? 'bg-card font-semibold text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <FileJson className="h-3.5 w-3.5" />
                ورود مستقیم JSON
              </button>
            </div>

            {savedBook?.slug && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenReaderEditor(savedBook.slug)}
                className="h-8 gap-1.5 rounded-lg text-xs"
              >
                <Languages className="h-3.5 w-3.5 text-primary" />
                باز کردن در ویرایشگر کتاب‌خوان
              </Button>
            )}
          </div>

          {step2Mode === 'epub' ? (
            loadingExistingContent ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border/70 bg-card py-16 text-xs text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <span>در حال بارگذاری فصل‌ها و صفحات کتاب برای ترجمه...</span>
              </div>
            ) : (
              <EpubBatchStudio
                initialParsedBook={epubData}
                existingBookSlug={savedBook?.slug}
                hideMetadataCard={Boolean(savedBook || title.trim())}
                availableBooks={allBooks}
                bookMetaOverride={syncedBookMetaOverride}
                autoStartGemini={autoStartStep2Gemini}
                onAutoStartGeminiHandled={() => setAutoStartStep2Gemini(false)}
                geminiTabId={geminiTabId}
                onGeminiTabIdChange={setGeminiTabId}
                onParsedBookChange={(next) => {
                  setEpubData(next)
                  onEpubParsed?.(next)
                }}
                onBookCreated={async (createdSlug) => {
                  setEpubCommitted(true)
                  await onRefreshAfterImport?.(createdSlug)
                  if (!savedBook) {
                    const freshBooks = await listBooksAdminAction().catch(() => [])
                    const created = freshBooks.find((b) => b.slug === createdSlug)
                    if (created) {
                      setSavedBook(created)
                      setSlug(created.slug)
                      onSaved({ book: created })
                    }
                  }
                  setFeedback({
                    type: 'success',
                    text: 'محتوا و ترجمه‌های کتاب با موفقیت ذخیره شدند.',
                  })
                }}
              />
            )
          ) : (
            <InlinePromptAssistant
              promptIds={['book-content', 'epub-batch']}
              defaultOpen
              title="ورود مستقیم JSON فصل‌ها و ترجمه"
              contextSuffix={
                savedBook
                  ? `bookTitle: ${savedBook.title}\nbookSlug: ${savedBook.slug}\nlevel: ${savedBook.level}`
                  : epubData
                    ? `bookTitle: ${title || epubData.title}\nbookSlug: ${slug || epubData.slug}\nlevel: ${level}`
                    : undefined
              }
              onDirectImport={handleDirectImportStep2}
              importLabel="ثبت صفحات"
              onOpenImportedBook={(bookSlug) => onOpenReaderEditor(bookSlug)}
            />
          )}

          <div className="flex items-center justify-between border-t border-border/60 pt-4">
            <Button type="button" variant="outline" onClick={() => setStep(1)} className="rounded-lg">
              <ArrowRight className="ml-1.5 h-4 w-4" />
              مشخصات
            </Button>
            <Button
              type="button"
              disabled={!savedBook}
              onClick={() => savedBook && setStep(3)}
              className="rounded-lg px-5"
            >
              انتشار
              <ArrowLeft className="mr-1.5 h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3: Publish */}
      {step === 3 && savedBook && (
        <div className="space-y-5 rounded-xl border border-border/70 bg-card p-6">
          {totalKnownPages === 0 && (
            <div
              role="alert"
              className="flex items-center gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-foreground"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>این کتاب هنوز صفحه‌ای ندارد.</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-foreground">{savedBook.title}</h3>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {savedBook.isPublished ? 'منتشر شده' : 'پیش‌نویس'}
                {totalKnownPages > 0 ? ` · ${formatFaNumber(totalKnownPages)} صفحه` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={savedBook.isPublished ? 'outline' : 'default'}
                disabled={saving}
                onClick={() => void handleTogglePublish(!savedBook.isPublished)}
                className="rounded-lg"
              >
                {saving && <Loader2 className="ml-1.5 h-4 w-4 animate-spin" />}
                {savedBook.isPublished ? 'انتقال به پیش‌نویس' : 'انتشار'}
              </Button>
              <a
                href={`/books/${encodeURIComponent(savedBook.slug)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
              >
                <BookOpen className="h-3.5 w-3.5" />
                صفحه کتاب
                <ExternalLink className="h-3 w-3 opacity-60" />
              </a>
              <a
                href={`/books/read/${encodeURIComponent(savedBook.slug)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
              >
                کتاب‌خوان
                <ExternalLink className="h-3 w-3 opacity-60" />
              </a>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-border/60 pt-4">
            <Button type="button" variant="outline" onClick={() => setStep(2)} className="rounded-lg">
              <ArrowRight className="ml-1.5 h-4 w-4" />
              محتوا و ترجمه
            </Button>
            <Button type="button" variant="outline" onClick={onCancel} className="rounded-lg">
              بازگشت به فهرست
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
