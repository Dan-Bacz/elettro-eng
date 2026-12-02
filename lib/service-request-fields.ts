export const serviceRequestSteps = [
  { title: 'Service and property', fields: ['option', 'propertyType', 'nature', 'priority'] },
  { title: 'Client and site', fields: ['name', 'email', 'phone', 'address', 'propertyName', 'siteContact', 'accessibility'] },
  { title: 'Project requirements', fields: ['description', 'outcome', 'budget', 'materials', 'completionDate', 'additional'] },
  { title: 'Preferred inspection', fields: ['inspectionDate', 'inspectionTime', 'alternativeDate', 'availability'] },
] as const

export const serviceRequestLabels = {
  option: 'Service option', propertyType: 'Property type', nature: 'Nature of the project', priority: 'Priority',
  name: 'Client name', email: 'Email address', phone: 'Contact number', address: 'Complete project address',
  propertyName: 'Property or establishment name', siteContact: 'Authorized site contact', accessibility: 'Site access information',
  description: 'Project description', outcome: 'Expected outcome', budget: 'Estimated budget (PHP)',
  materials: 'Material supply preference', completionDate: 'Preferred completion date', additional: 'Additional requirements',
  inspectionDate: 'Preferred inspection date', inspectionTime: 'Preferred inspection time',
  alternativeDate: 'Alternative inspection date', availability: 'Availability notes',
} as const

export const requiredServiceFields = ['option', 'propertyType', 'nature', 'priority', 'name', 'email', 'phone', 'address', 'description'] as const
export type ServiceField = keyof typeof serviceRequestLabels
export type ServiceAnswers = Partial<Record<ServiceField, string>>
export type RequestDetails = {
  answers: ServiceAnswers
  requirements: Record<string, string>
  termsAcknowledged: boolean
  acknowledgedTerms?: string
  serviceTitle?: string
}

export const listCatalogFields = ['options', 'propertyTypes', 'requirements', 'inclusions', 'exclusions', 'packages', 'documents', 'process', 'faq'] as const
export const textCatalogFields = ['short', 'imageUrl', 'pricing', 'duration', 'inspection', 'warranty', 'terms'] as const
export type ServiceCatalogDetails = Partial<Record<typeof listCatalogFields[number], string[]> & Record<typeof textCatalogFields[number], string>>

export const catalogLabels: Record<keyof ServiceCatalogDetails, string> = {
  options: 'Service options', propertyTypes: 'Supported property types', requirements: 'Client requirements',
  inclusions: 'Inclusions', exclusions: 'Exclusions', packages: 'Packages', documents: 'Supporting documents',
  process: 'Service process', faq: 'Frequently asked questions', short: 'Short description', imageUrl: 'Service image URL',
  pricing: 'Pricing arrangement', duration: 'Estimated duration', inspection: 'Site inspection requirements',
  warranty: 'Warranty availability', terms: 'Terms and conditions',
}

export const serviceRequestReference = (id: string) => 'SR-' + id.toUpperCase()
export const maxServiceAttachments = 3
export const maxServiceAttachmentBytes = 1024 * 1024
export const serviceAttachmentTypes = ['image/jpeg', 'image/png', 'application/pdf'] as const
