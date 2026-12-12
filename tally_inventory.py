import json
import re
from parse_inventory import parse_xlsx

def normalize_name(name):
    if not name:
        return ""
    # remove parenthetical info like "(Anydesk)", "(Resigned)", "- New", "-old"
    name = re.sub(r'\(.*?\)', '', name)
    name = re.sub(r'[-–—]\s*(new|old|resigned)', '', name, flags=re.IGNORECASE)
    # remove special chars and lowercase
    name = re.sub(r'[^a-zA-Z0-9\s]', '', name).strip().lower()
    return name

def col_letter(ref):
    return re.match(r'([A-Z]+)', ref).group(1)

def run():
    # Load staff directory
    with open('frontend/src/data/staff-directory.json', 'r', encoding='utf-8') as f:
        staff_list = json.load(f)
    print(f"Loaded {len(staff_list)} staff members from staff-directory.json")

    # Build staff lookup maps
    # by normalized name
    staff_by_norm = {}
    for s in staff_list:
        norm = normalize_name(s.get('name', ''))
        if norm:
            staff_by_norm[norm] = s
            # also index individual parts (first name + last name)
            parts = norm.split()
            if len(parts) >= 2:
                # first name
                staff_by_norm[parts[0]] = staff_by_norm.get(parts[0], s)
                # last name
                staff_by_norm[parts[-1]] = staff_by_norm.get(parts[-1], s)

    wb = parse_xlsx('New IT Inventory.xlsx')
    all_assets = []
    
    # We will process each sheet
    for sheet_name, rows in wb.items():
        if not rows or len(rows) < 2:
            continue
            
        header_row = rows[0][1]
        # map col letter to header text
        col_to_header = {}
        for ref, text in header_row.items():
            if text:
                c_let = col_letter(ref)
                col_to_header[c_let] = str(text).strip().lower()
                
        print(f"\nProcessing Sheet [{sheet_name}] with {len(rows)-1} rows...")
        # print col mapping
        header_summary = {k: v for k, v in col_to_header.items()}
        # print(f"Headers: {header_summary}")

        for row_idx, cells in rows[1:]:
            if not cells or not any(cells.values()):
                continue
                
            # map row by header name
            row_dict = {}
            for ref, val in cells.items():
                c_let = col_letter(ref)
                header_name = col_to_header.get(c_let)
                if header_name:
                    row_dict[header_name] = str(val).strip() if val is not None else ""
                else:
                    row_dict[f"col_{c_let}"] = str(val).strip() if val is not None else ""
            
            # Extract fields flexibly
            asset_code = row_dict.get('asset code') or row_dict.get('col_A') or ''
            user_raw = row_dict.get('user') or ''
            serial_no = row_dict.get('serial number') or ''
            company = row_dict.get('company') or sheet_name
            designation = row_dict.get('designation') or ''
            department = row_dict.get('department') or ''
            device_type = row_dict.get('device type') or 'Laptop'
            computer_name = row_dict.get('computer name') or ''
            model = row_dict.get('model') or ''
            billed_company = row_dict.get('billed company') or company
            details = row_dict.get('details') or ''
            processor = row_dict.get('processor') or ''
            hdd = row_dict.get('hdd gb/tb') or ''
            ssd = row_dict.get('updated ssd') or ''
            ram = row_dict.get('ram gb') or ''
            desc = row_dict.get('desciption') or row_dict.get('description') or ''
            
            # If asset_code is empty and there's no model and no user, skip empty rows
            if not asset_code and not user_raw and not model and not serial_no:
                continue

            all_assets.append({
                'sheet': sheet_name,
                'row': row_idx,
                'assetCode': asset_code,
                'userRaw': user_raw,
                'company': company,
                'department': department,
                'designation': designation,
                'deviceType': device_type,
                'computerName': computer_name,
                'model': model,
                'billedCompany': billed_company,
                'serialNumber': serial_no,
                'details': details,
                'processor': processor,
                'hdd': hdd,
                'ssd': ssd,
                'ram': ram,
                'description': desc,
                'raw': row_dict
            })
            
    print(f"\n==========================================")
    print(f"Total valid asset entries found across all sheets: {len(all_assets)}")
    
    # Analyze user matching
    matched = 0
    unmatched_users = set()
    pool_or_shared = 0
    resigned_explicit = 0
    
    for a in all_assets:
        u_raw = a['userRaw']
        if not u_raw:
            a['allocationStatus'] = 'UNASSIGNED_POOL'
            continue
            
        u_lower = u_raw.lower()
        if any(term in u_lower for term in ['pool', 'server', 'backup', 'shared', 'stock', 'it department', 'spare', 'repair']):
            a['allocationStatus'] = 'IT_POOL'
            pool_or_shared += 1
            continue
            
        if any(term in u_lower for term in ['resigned', 'old', 'left', 'resign']):
            a['allocationStatus'] = 'RETURNED_RESIGNED'
            resigned_explicit += 1
            continue
            
        norm = normalize_name(u_raw)
        matched_staff = None
        if norm in staff_by_norm:
            matched_staff = staff_by_norm[norm]
        else:
            # try fuzzy or substring
            for s in staff_list:
                s_norm = normalize_name(s.get('name', ''))
                if s_norm and (norm in s_norm or s_norm in norm):
                    matched_staff = s
                    break
                    
        if matched_staff:
            matched += 1
            a['allocationStatus'] = 'ASSIGNED_ACTIVE'
            a['matchedStaff'] = matched_staff
        else:
            unmatched_users.add(u_raw)
            a['allocationStatus'] = 'RESIGNED_OR_UNLISTED'
            
    print(f"Matched Active Staff: {matched}")
    print(f"IT Pool / Server / Spare: {pool_or_shared}")
    print(f"Explicitly Resigned/Old in Excel: {resigned_explicit}")
    print(f"Unmatched (Resigned / Former / Not in Staff Roster): {len(unmatched_users)}")
    print(f"Sample unmatched users (likely resigned): {list(unmatched_users)[:20]}")

if __name__ == '__main__':
    run()
