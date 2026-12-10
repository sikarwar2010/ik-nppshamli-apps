import {
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator"

export class CreatePublicPropertyTaxPaymentDto {
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  surveyId!: string

  @IsString()
  @Matches(/^\d{10}$/, { message: "payerMobile must be exactly 10 digits" })
  payerMobile!: string

  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  payerEmail?: string

  /**
   * Pay only some tax heads (e.g. ["WATER_TAX"]). Omitted → every outstanding
   * head. Each selected head is paid in full (its outstanding balance).
   */
  @IsOptional()
  @IsArray()
  @IsIn(["PROPERTY_TAX", "WATER_TAX", "DRAINAGE_TAX", "PENALTY"], {
    each: true,
  })
  heads?: Array<"PROPERTY_TAX" | "WATER_TAX" | "DRAINAGE_TAX" | "PENALTY">
}
