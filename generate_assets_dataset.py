import os
import json
import re
from parse_inventory import parse_xlsx

COMPANY_MAP = {
    'sci': 'SCI',
    'mulberry': 'Mulberry',
    'mulberry holdings': 'Mulberry',
    'hq colombo': 'HQ by W15',
    'hq by w15': 'HQ by W15',
    'hq': 'HQ by W15',
    'bravo holdings': 'W15 Hanthana',
    'w15 hanthana': 'W15 Hanthana',
    'core holdings lanka': 'W15 Ambuluwawa',
    'w15 ambuluwawa': 'W15 Ambuluwawa',
    'almond trees & illook villa': 'Almond Trees & Illook Villa',
    'almond trees': 'Almond Trees & Illook Villa',
    'amtrad': 'Amtrad',
    'amtrad limited': 'Amtrad',
    'lrd plc': 'LRD',
    'lrd': 'LRD',
    'sheet4': 'Ceylon Unfiltered',
    'ceylon unfiltered': 'Ceylon Unfiltered',
    'w15 weligama': 'W15 Weligama',
    'w15': 'HQ by W15',
}

HOD_MAPPING = {
    ('sci', 'administration'): 'R G Dushmantha Kasun / Nishanthini Maheshan',
    ('sci', 'corporate finance & research'): 'Dilum Dahanayaka',
    ('sci', 'digital marketing'): 'Dalawathumulla Gamage Mithu Nirmana',
    ('sci', 'human resource'): 'Kotte Hewa Dilini Wathsala De Silva',
    ('sci', 'human resources'): 'Kotte Hewa Dilini Wathsala De Silva',
    ('sci', 'it'): 'Hariharan Wijayasekaran',
    ('sci', 'legal'): 'Upamalika Liyanage Samarasooriya',
    ('sci', 'maintenance'): 'Uggalla Arachchige Anura Pathmanatha',
    ('sci', 'operations'): 'Snell Caine Rodrigo',
    ('sci', 'planning & development'): 'Mohamed Hussain Mohamed Fohaadd / Hondamuni Aaron Amantha Francis De Soyza',
    ('sci', 'sales & lettings'): 'Jayasundara Mudiyanse Ishara Udayangi / Panthiyage Nadeera Hiroshini Fernando',
    ('sci', 'sales & letting'): 'Jayasundara Mudiyanse Ishara Udayangi / Panthiyage Nadeera Hiroshini Fernando',
    ('sci', 'sales w15'): 'Natasha Ranmali Induruwana',
    ('mulberry', 'operations'): 'Mohomed Arooz Razik / Nasurulla Rifky Ahamed',
    ('lrd', 'house keeping'): 'Kurukula Suriya Pradeep Asanka Fernando',
    ('lrd', 'operations'): 'Hettiarachchillage Udesh Heshan Hettiarachchi',
    ('lrd', 'facilities management'): 'Isuru',
    ('amtrad', 'factory'): 'Senarath Appuhamilage Nayana Deepthi Senarath / Ganehi Achchi Kankanamalage Kaman Indrjith Ganehiarachchi',
    ('amtrad', 'head office'): 'Kariyawasam Haputantri Gamage Sumanarathne',
    ('amtrad', 'accounts'): 'Damith',
    ('hq by w15', 'headquarters'): 'Vasitharan',
    ('w15 hanthana', 'operation executive'): 'Nishanthika',
    ('w15 ambuluwawa', 'resident manager'): 'Amila',
}

def clean_text(val):
    if val is None:
        return ""
    return str(val).strip()

def normalize_name(name):
    if not name:
        return ""
    name = re.sub(r'\(.*?\)', '', name)
    name = re.sub(r'[-–—]\s*(new|old|resigned)', '', name, flags=re.IGNORECASE)
    name = re.sub(r'[^a-zA-Z0-9\s]', '', name).strip().lower()
    return name

def col_letter(ref):
    return re.match(r'([A-Z]+)', ref).group(1)

def run():
    with open('frontend/src/data/staff-directory.json', 'r', encoding='utf-8') as f:
        staff_list = json.load(f)
    print(f"Loaded {len(staff_list)} active staff members from staff-directory.json")

    # Build lookup dictionaries
    staff_by_norm = {}
    staff_by_part = {}
    for s in staff_list:
        name = s.get('name', '')
        norm = normalize_name(name)
        if norm:
            staff_by_norm[norm] = s
            parts = norm.split()
            for p in parts:
                if len(p) >= 3:
                    if p not in staff_by_part:
                        staff_by_part[p] = []
                    staff_by_part[p].append(s)

    wb = parse_xlsx('New IT Inventory.xlsx')
    assets = []
    asset_id_counter = 1

    for sheet_name, rows in wb.items():
        if not rows or len(rows) < 2:
            continue

        canonical_sheet_company = COMPANY_MAP.get(sheet_name.lower().strip(), sheet_name)

        for row_idx, cells in rows[1:]:
            # Filter empty rows
            text_cells = {col_letter(k): str(v).strip() for k, v in cells.items() if v and str(v).strip()}
            if not text_cells:
                continue
            if len(text_cells) == 1 and 'B' in text_cells and text_cells['B'].replace('.','').isdigit():
                continue
            if len(text_cells) < 2:
                continue

            # Extract by column letters according to sheet structure
            asset_code = text_cells.get('A', '')
            serial_no = ''
            user_raw = ''
            comp_raw = ''
            designation = ''
            dept = ''
            device_type = ''
            comp_name = ''
            model = ''
            billed_company = ''
            details = ''
            processor = ''
            hdd = ''
            ssd = ''
            ram = ''
            desc = ''

            if sheet_name == 'SCI':
                # SCI column layout
                serial_no = text_cells.get('C', '')
                user_raw = text_cells.get('D', '')
                comp_raw = text_cells.get('E', '') or canonical_sheet_company
                designation = text_cells.get('F', '')
                dept = text_cells.get('G', '')
                device_type = text_cells.get('H', '') or 'Desktop'
                comp_name = text_cells.get('I', '')
                model = text_cells.get('J', '')
                billed_company = text_cells.get('K', '') or comp_raw
                details = text_cells.get('L', '')
                processor = text_cells.get('M', '')
                hdd = text_cells.get('N', '')
                ssd = text_cells.get('O', '')
                ram = text_cells.get('P', '')
                desc = text_cells.get('Q', '')

            elif sheet_name == 'Mulberry':
                # Mulberry column layout
                serial_no = text_cells.get('C', '')
                user_raw = text_cells.get('D', '')
                comp_raw = text_cells.get('E', '') or canonical_sheet_company
                designation = text_cells.get('F', '')
                dept = text_cells.get('G', '')
                device_type = text_cells.get('H', '') or 'Laptop'
                comp_name = text_cells.get('I', '')
                model = text_cells.get('J', '')
                billed_company = text_cells.get('K', '') or comp_raw
                processor = text_cells.get('L', '')
                hdd = text_cells.get('M', '')
                ssd = text_cells.get('N', '')
                ram = text_cells.get('O', '')
                desc = text_cells.get('Q', '')

            else:
                # Other sheets: HQ Colombo, Bravo Holdings, Core Holdings, Almond Trees, Amtrad, LRD, Sheet4
                user_raw = text_cells.get('C', '')
                comp_raw = text_cells.get('D', '') or canonical_sheet_company
                designation = text_cells.get('E', '')
                dept = text_cells.get('F', '')
                device_type = text_cells.get('G', '') or 'Laptop'
                comp_name = text_cells.get('H', '')
                model = text_cells.get('I', '')
                billed_company = text_cells.get('J', '') or comp_raw
                details = text_cells.get('K', '')
                serial_no = text_cells.get('L', '')
                processor = text_cells.get('M', '')
                hdd = text_cells.get('N', '')
                ssd = text_cells.get('O', '')
                ram = text_cells.get('P', '')
                desc = text_cells.get('R', '')

            # Normalize company
            clean_comp = COMPANY_MAP.get(comp_raw.lower().strip(), canonical_sheet_company)
            if not clean_comp:
                clean_comp = canonical_sheet_company

            # Normalize device type
            dtype_lower = device_type.lower()
            if 'laptop' in dtype_lower:
                canonical_dtype = 'Laptop'
            elif 'desktop' in dtype_lower or 'pc box' in dtype_lower:
                canonical_dtype = 'Desktop'
            elif 'monitor' in dtype_lower:
                canonical_dtype = 'Monitor'
            elif 'keyboard' in dtype_lower:
                canonical_dtype = 'Keyboard'
            elif 'mouse' in dtype_lower:
                canonical_dtype = 'Mouse'
            elif 'printer' in dtype_lower:
                canonical_dtype = 'Printer'
            elif 'server' in dtype_lower:
                canonical_dtype = 'Server'
            elif 'tablet' in dtype_lower:
                canonical_dtype = 'Tablet'
            elif 'ups' in dtype_lower:
                canonical_dtype = 'UPS'
            else:
                canonical_dtype = device_type.capitalize() or 'IT Asset'

            # Ensure Asset Code
            if not asset_code or asset_code.replace('.','').isdigit():
                prefix = {
                    'SCI': 'SCIPC',
                    'Mulberry': 'MULPC',
                    'HQ by W15': 'HQCPC',
                    'W15 Hanthana': 'BHPC',
                    'W15 Ambuluwawa': 'CHPC',
                    'Almond Trees & Illook Villa': 'ALTRPC',
                    'Amtrad': 'AMTPC',
                    'LRD': 'LRDPC',
                    'Ceylon Unfiltered': 'CEYF',
                }.get(clean_comp, 'AST')
                asset_code = f"{prefix}-{str(asset_id_counter).zfill(4)}"

            # Allocation Status and Resigned User Handling
            allocation_status = 'ASSIGNED_ACTIVE'
            status = 'IN_USE'
            matched_staff = None
            former_user = None

            u_clean = user_raw.strip()
            u_lower = u_clean.lower()

            is_explicit_resigned = any(t in u_lower for t in ['resigned', 'old', 'left', 'with mr. hardy', 'former'])
            is_pool_or_infra = any(t in u_lower for t in ['pool', 'server', 'backup', 'shared', 'stock', 'it department', 'spare', 'repair', 'conference', 'reception', 'guest', 'finance common'])

            if is_pool_or_infra:
                allocation_status = 'IT_POOL'
                status = 'AVAILABLE' if 'server' not in u_lower and 'reception' not in u_lower else 'IN_USE'
                assigned_to_name = None
                assigned_to_email = None
                assigned_to_id = None
                device_note = f"Shared / Pool resource: {u_clean}"
            elif is_explicit_resigned:
                allocation_status = 'RETURNED_RESIGNED'
                status = 'AVAILABLE'
                former_user = f"{u_clean} (Resigned / Former Employee)"
                assigned_to_name = None
                assigned_to_email = None
                assigned_to_id = None
                device_note = f"Previously used by {u_clean}; returned upon employee resignation"
            elif not u_clean:
                allocation_status = 'UNASSIGNED_POOL'
                status = 'AVAILABLE'
                assigned_to_name = None
                assigned_to_email = None
                assigned_to_id = None
                device_note = "Unassigned hardware in inventory pool"
            else:
                # Attempt to match active staff
                norm_u = normalize_name(u_clean)
                if norm_u in staff_by_norm:
                    matched_staff = staff_by_norm[norm_u]
                elif len(norm_u.split()) == 1 and norm_u in staff_by_part and len(staff_by_part[norm_u]) == 1:
                    matched_staff = staff_by_part[norm_u][0]
                else:
                    for s in staff_list:
                        s_norm = normalize_name(s.get('name', ''))
                        if s_norm and (norm_u == s_norm or (len(norm_u) >= 4 and norm_u in s_norm)):
                            matched_staff = s
                            break

                if matched_staff:
                    allocation_status = 'ASSIGNED_ACTIVE'
                    status = 'IN_USE'
                    assigned_to_name = matched_staff.get('name')
                    assigned_to_email = matched_staff.get('email')
                    assigned_to_id = matched_staff.get('id') or matched_staff.get('email')
                    clean_comp = matched_staff.get('company') or clean_comp
                    dept = matched_staff.get('department') or dept
                    designation = matched_staff.get('designation') or designation
                    device_note = f"Actively deployed to {assigned_to_name}"
                else:
                    # Unmatched in active directory -> Former/Resigned employee!
                    allocation_status = 'RETURNED_RESIGNED'
                    status = 'AVAILABLE'
                    former_user = f"{u_clean} (Resigned / Former Employee)"
                    assigned_to_name = None
                    assigned_to_email = None
                    assigned_to_id = None
                    device_note = f"Former staff member ({u_clean}) resigned; asset available in IT stock for reallocation"

            # Determine HOD
            hod_key = (clean_comp.lower().strip(), dept.lower().strip())
            assigned_hod = HOD_MAPPING.get(hod_key, '')
            if not assigned_hod and matched_staff:
                assigned_hod = matched_staff.get('reportingTo') or ''

            combined_storage = f"{ssd or ''} {hdd or ''}".strip() or 'N/A'

            asset_record = {
                'id': f"ast-{str(asset_id_counter).zfill(4)}",
                'assetCode': asset_code,
                'assetTag': asset_code,
                'name': f"{canonical_dtype} - {model or asset_code}".strip(),
                'type': canonical_dtype.upper(),
                'deviceType': canonical_dtype,
                'company': clean_comp,
                'billingCompany': clean_comp,
                'department': dept or 'General IT',
                'departmentName': dept or 'General IT',
                'designation': designation,
                'assignedHod': assigned_hod,
                'model': model or 'Standard Business Grade',
                'serialNumber': serial_no or 'N/A',
                'computerName': comp_name,
                'processor': processor,
                'ram': ram,
                'hdd': hdd,
                'ssd': ssd,
                'storage': combined_storage,
                'status': status,
                'allocationStatus': allocation_status,
                'assignedToName': assigned_to_name,
                'assignedToEmail': assigned_to_email,
                'assignedToId': assigned_to_id,
                'formerUser': former_user,
                'notes': f"{desc}. {details}. {device_note}".strip(' .'),
                'sheetSource': sheet_name,
                'sheetRow': row_idx,
                'qrCode': f"https://api.qrserver.com/v1/create-qr-code/?size=150x150&data={asset_code}",
                'createdAt': '2026-11-24T00:00:00.000Z',
                'updatedAt': '2026-11-24T00:00:00.000Z',
            }

            assets.append(asset_record)
            asset_id_counter += 1

    print(f"\n================ SUMMARY ================")
    print(f"Total Assets Processed: {len(assets)}")
    active_count = len([a for a in assets if a['allocationStatus'] == 'ASSIGNED_ACTIVE'])
    resigned_count = len([a for a in assets if a['allocationStatus'] == 'RETURNED_RESIGNED'])
    pool_count = len([a for a in assets if a['allocationStatus'] in ('IT_POOL', 'UNASSIGNED_POOL')])
    print(f"Active Assigned Assets: {active_count}")
    print(f"Resigned / Former Staff Assets: {resigned_count}")
    print(f"IT Pool & Infrastructure: {pool_count}")

    os.makedirs('frontend/src/data', exist_ok=True)
    os.makedirs('backend/src/data', exist_ok=True)

    with open('frontend/src/data/it-assets-inventory.json', 'w', encoding='utf-8') as f:
        json.dump(assets, f, indent=2)
    print("Saved to frontend/src/data/it-assets-inventory.json")

    with open('backend/src/data/it-assets-inventory.json', 'w', encoding='utf-8') as f:
        json.dump(assets, f, indent=2)
    print("Saved to backend/src/data/it-assets-inventory.json")

if __name__ == '__main__':
    run()
